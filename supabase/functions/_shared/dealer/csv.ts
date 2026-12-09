// supabase/functions/_shared/dealer/csv.ts
//
// Small RFC-4180-style CSV parser + dealer price CSV row parsing. Pure; the server re-validates on
// commit, so the browser never gets to decide what is "valid".

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

export interface PriceCsvRow {
  line: number;
  sku: string;
  /** The product's number as the price grid shows it (#317). When given it identifies the row, SKU or not. */
  variantId: number | null;
  visible: boolean | null;
  /** Price in rupees as typed; converted to paise by the caller after validation. */
  priceRupees: number | null;
  taxBasis: "exclusive" | "inclusive" | null;
  minQty: number | null;
  /** Volume tier this price applies from (default 1). */
  tierQty: number;
  qtyMultiple: number | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  /** True when the row was changed in the import preview. */
  edited: boolean;
  errors: string[];
}

export const PRICE_CSV_MAX_ROWS = 10_000;
/** The same limit in characters (about 400 per row at most), checked before the file is even parsed. */
export const PRICE_CSV_MAX_CHARS = 5_000_000;

/** Dealers and admins are in India: a bare date means midnight IST, the same instant the price grid saves. */
const IST_OFFSET_MS = 330 * 60_000;

/** The calendar day (yyyy-mm-dd) a stored time falls on in India, or "" for none. */
export function istDay(iso: string | null | undefined): string {
  return iso ? new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10) : "";
}

/** yyyy-mm-dd or dd-mm-yyyy (day first, as written in India); other full timestamps are taken as they are. */
function parseDate(value: string): string | null {
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (ymd || dmy) {
    const [y, m, d] = ymd ? [+ymd[1], +ymd[2], +ymd[3]] : [+dmy![3], +dmy![2], +dmy![1]];
    const utc = new Date(Date.UTC(y, m - 1, d));
    if (utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) return null; // e.g. 31-02-2027
    return new Date(utc.getTime() - IST_OFFSET_MS).toISOString();
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

const HEADER_ALIASES: Record<string, string> = {
  id: "id",
  "variant id": "id",
  visible: "visible",
  from: "start",
  until: "end",
  "dealer price (₹)": "price",
  sku: "sku",
  "internal reference": "sku",
  code: "sku",
  price: "price",
  "dealer price": "price",
  "unit price": "price",
  tax: "tax",
  "tax basis": "tax",
  moq: "moq",
  "min qty": "moq",
  "minimum quantity": "moq",
  multiple: "multiple",
  "qty multiple": "multiple",
  "quantity multiple": "multiple",
  start: "start",
  "starts at": "start",
  "start date": "start",
  end: "end",
  "ends at": "end",
  "end date": "end",
  note: "note",
  "deal note": "note",
  tier: "tier",
  "tier qty": "tier",
  "volume from": "tier",
};

/**
 * A change made to one file row in the import preview, by the row's line number. Each value is text in
 * the same format as the file, so it goes through exactly the same checks; "" clears the cell.
 */
export type PriceRowEdit = Partial<Record<"price" | "tax" | "start" | "end" | "moq" | "visible", string>>;

export function parsePriceCsv(text: string, edits: Record<number, PriceRowEdit> = {}): { rows: PriceCsvRow[]; fatal: string | null } {
  const grid = parseCsv(text);
  if (grid.length < 2) return { rows: [], fatal: "The file needs a header row and at least one data row" };
  if (grid.length - 1 > PRICE_CSV_MAX_ROWS) return { rows: [], fatal: `At most ${PRICE_CSV_MAX_ROWS} rows per import` };

  const columns = grid[0].map((h) => HEADER_ALIASES[h.trim().toLowerCase()] ?? null);
  if (!columns.includes("sku") && !columns.includes("id")) return { rows: [], fatal: 'Missing a "sku" or "ID" column' };
  if (!columns.includes("price")) return { rows: [], fatal: 'Missing a "price" column' };

  const rows: PriceCsvRow[] = grid.slice(1).map((cells, idx) => {
    const edit = edits[idx + 2];
    const get = (name: string): string => {
      if (edit && name in edit) return (edit[name as keyof PriceRowEdit] ?? "").trim();
      const i = columns.indexOf(name);
      return i >= 0 ? (cells[i] ?? "").trim() : "";
    };
    const errors: string[] = [];
    const sku = get("sku");
    const idRaw = get("id").replace(/^#/, "");
    const variantId = /^\d{1,12}$/.test(idRaw) && Number(idRaw) > 0 ? Number(idRaw) : null;
    if (idRaw && variantId === null) errors.push(`ID "${get("id")}" is not a product number`);
    else if (!sku && variantId === null) errors.push("SKU is empty");

    const priceRaw = get("price").replace(/[₹,\s]/g, "");
    let priceRupees: number | null = null;
    // A template row for a product that has no price yet may stay empty.
    if (!priceRaw) {
      if (variantId === null) errors.push("Price is empty");
    }
    else if (!/^\d+(\.\d{1,2})?$/.test(priceRaw) || Number(priceRaw) <= 0) errors.push(`Price "${get("price")}" is not a positive amount with up to 2 decimals`);
    else priceRupees = Number(priceRaw);

    const taxRaw = get("tax").toLowerCase();
    let taxBasis: PriceCsvRow["taxBasis"] = null;
    if (taxRaw) {
      if (["exclusive", "excl", "ex", "excl. tax", "excl tax"].includes(taxRaw)) taxBasis = "exclusive";
      else if (["inclusive", "incl", "inc", "incl. tax", "incl tax"].includes(taxRaw)) taxBasis = "inclusive";
      else errors.push(`Tax basis "${get("tax")}" must be exclusive or inclusive`);
    }

    const intOrNull = (name: string, label: string): number | null => {
      const v = get(name);
      if (!v) return null;
      if (!/^\d+$/.test(v) || Number(v) < 1) {
        errors.push(`${label} "${v}" must be a whole number of 1 or more`);
        return null;
      }
      return Number(v);
    };
    const dateOrNull = (name: string, label: string): string | null => {
      const v = get(name);
      if (!v) return null;
      const parsed = parseDate(v);
      if (parsed === null) errors.push(`${label} "${v}" is not a valid date`);
      return parsed;
    };

    const visibleRaw = get("visible").toLowerCase();
    let visible: boolean | null = null;
    if (["yes", "y", "true", "1"].includes(visibleRaw)) visible = true;
    else if (["no", "n", "false", "0"].includes(visibleRaw)) visible = false;
    else if (visibleRaw) errors.push(`Visible "${get("visible")}" must be Yes or No`);

    const startsAt = dateOrNull("start", "Start date");
    const endsAt = dateOrNull("end", "End date");
    if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) errors.push("End date must be after the start date");

    return {
      line: idx + 2,
      sku,
      variantId,
      visible,
      priceRupees,
      taxBasis,
      minQty: intOrNull("moq", "Minimum quantity"),
      tierQty: intOrNull("tier", "Tier quantity") ?? 1,
      qtyMultiple: intOrNull("multiple", "Quantity multiple"),
      startsAt,
      endsAt,
      note: get("note") || null,
      edited: !!edit,
      errors,
    };
  });
  return { rows, fatal: null };
}
