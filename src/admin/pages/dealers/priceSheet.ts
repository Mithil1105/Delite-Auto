/**
 * The dealer price template as a real Excel file: the price grid's columns (without Visible and Status),
 * pre-filled with the dealer's products, with drop-downs for tax and dates. Reading a filled file gives the
 * CSV the server's import already understands, so the server stays the only judge of what is valid.
 *
 * Written by hand (an .xlsx is a zip of small XML files) so no spreadsheet library is needed.
 */
import type { GridRow } from "./adminDealerApi";
import { toDateInput } from "./dealerAdminUi";

const HEADERS = ["ID", "Product / Variant", "SKU", "Public ref. (₹)", "Dealer price (₹)", "Tax", "From", "Until", "MOQ"];
const WIDTHS = [8, 52, 18, 16, 18, 12, 14, 14, 8];

/** Rows offered in the date drop-downs, starting today. */
const DATE_CHOICES = 731;
/** Cell styles, by position in styles.xml. */
const STYLE = { header: 1, date: 2, money: 3, info: 4, infoMoney: 5 };

const escapeXml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const column = (i: number) => String.fromCharCode(65 + i);
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const toSerial = (day: string) => (Date.parse(`${day}T00:00:00Z`) - EXCEL_EPOCH) / 86_400_000;
const fromSerial = (serial: number) => new Date(EXCEL_EPOCH + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10);

function cell(ref: string, value: string | number | null, style?: number): string {
  const s = style ? ` s="${style}"` : "";
  if (value === null || value === "") return style ? `<c r="${ref}"${s}/>` : "";
  if (typeof value === "number") return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
}

function priceRow(r: GridRow, n: number): string {
  const p = r.draftPrice ?? r.activePrice;
  const day = (iso: string | null | undefined) => (iso ? toSerial(toDateInput(iso)) : null);
  const values: [string | number | null, number?][] = [
    [r.variantId, STYLE.info],
    [r.name, STYLE.info],
    [r.sku, STYLE.info],
    [r.publicPricePaise === null ? null : r.publicPricePaise / 100, STYLE.infoMoney],
    [p ? p.pricePaise / 100 : null, STYLE.money],
    [p?.taxBasis === "inclusive" ? "incl. tax" : "excl. tax"],
    [day(p?.startsAt), STYLE.date],
    [day(p?.endsAt), STYLE.date],
    [r.minQty],
  ];
  return `<row r="${n}">${values.map(([v, style], i) => cell(`${column(i)}${n}`, v, style)).join("")}</row>`;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function priceSheetXml(rows: GridRow[]): string {
  // Drop-downs reach past the last product so new SKUs can be typed underneath.
  const last = Math.max(rows.length + 200, 500);
  const rule = (range: string, type: string, formula: string, message: string, extra = "") =>
    `<dataValidation type="${type}" allowBlank="1" showInputMessage="1" showErrorMessage="1" ${extra} prompt="${escapeXml(message)}" error="${escapeXml(message)}" sqref="${range}"><formula1>${formula}</formula1></dataValidation>`;
  const rules = [
    rule(`E2:E${last}`, "decimal", "0.01", "Price in rupees, more than 0.", 'operator="greaterThanOrEqual"'),
    rule(`F2:F${last}`, "list", '"excl. tax,incl. tax"', "Choose excl. tax or incl. tax."),
    // A warning, not a block: a date that isn't in the list (an older one) may still be typed.
    rule(`G2:H${last}`, "list", `Dates!$A$1:$A$${DATE_CHOICES}`, "Pick a date from the list, or type it as dd-mm-yyyy.", 'errorStyle="warning"'),
    rule(`I2:I${last}`, "whole", "1", "Whole number, 1 or more.", 'operator="greaterThanOrEqual"'),
  ];
  const header = `<row r="1">${HEADERS.map((h, i) => cell(`${column(i)}1`, h, STYLE.header)).join("")}</row>`;
  const cols = WIDTHS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${i === 4 ? ` style="${STYLE.money}"` : i === 6 || i === 7 ? ` style="${STYLE.date}"` : ""}/>`).join("");
  return `${XML}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${header}${rows.map((r, i) => priceRow(r, i + 2)).join("")}</sheetData><dataValidations count="${rules.length}">${rules.join("")}</dataValidations></worksheet>`;
}

function dateSheetXml(today: string): string {
  const first = toSerial(today);
  const rows = Array.from({ length: DATE_CHOICES }, (_, i) => `<row r="${i + 1}">${cell(`A${i + 1}`, first + i, STYLE.date)}</row>`).join("");
  return `${XML}<worksheet ${NS}><cols><col min="1" max="1" width="14" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`;
}

const STYLES = `${XML}<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF6B7280"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EAF0"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="4" applyNumberFormat="1"/><xf xfId="0" fontId="2" applyFont="1"/><xf xfId="0" fontId="2" numFmtId="4" applyFont="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function buildPriceSheet(rows: GridRow[], today: string = toDateInput(new Date().toISOString())): Uint8Array {
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zip({
    "[Content_Types].xml": `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${type}.worksheet+xml"/></Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${XML}<workbook ${NS} xmlns:r="${REL}"><sheets><sheet name="Prices" sheetId="1" r:id="rId1"/><sheet name="Dates" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": STYLES,
    "xl/worksheets/sheet1.xml": priceSheetXml(rows),
    "xl/worksheets/sheet2.xml": dateSheetXml(today),
  });
}

// ------------------------------------------------------------------------------------------------
// Reading a filled file
// ------------------------------------------------------------------------------------------------

/** Sheet header (lower case) → CSV column. Columns not listed here are for the reader only. */
const CSV_COLUMNS: Record<string, string> = {
  id: "id",
  sku: "sku",
  "dealer price (₹)": "price",
  "dealer price": "price",
  price: "price",
  tax: "tax",
  from: "start",
  start: "start",
  until: "end",
  end: "end",
  moq: "moq",
  visible: "visible", // no longer in the template; still read from files downloaded earlier
  note: "note",
};

const elements = (xml: string, tag: string) => Array.from(new DOMParser().parseFromString(xml, "application/xml").getElementsByTagNameNS("*", tag));
const textOf = (el: Element) => Array.from(el.getElementsByTagNameNS("*", "t")).map((t) => t.textContent ?? "").join("");

function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** The first sheet of an .xlsx file, as the import CSV. */
export async function readPriceSheet(file: ArrayBuffer): Promise<string> {
  const entries = await unzip(new Uint8Array(file));
  const sheetId = elements((await entries("xl/workbook.xml")) ?? "", "sheet")[0]?.getAttributeNS(REL, "id");
  const target = elements((await entries("xl/_rels/workbook.xml.rels")) ?? "", "Relationship")
    .find((r) => r.getAttribute("Id") === sheetId)
    ?.getAttribute("Target");
  const sheet = target ? await entries(target.startsWith("/") ? target.slice(1) : `xl/${target}`) : null;
  if (!sheet) throw new Error("This doesn't look like an Excel (.xlsx) file");
  const sharedXml = await entries("xl/sharedStrings.xml");
  const shared = sharedXml ? elements(sharedXml, "si").map(textOf) : [];

  const grid = elements(sheet, "row").map((row) => {
    const values: { text: string; number: boolean }[] = [];
    Array.from(row.getElementsByTagNameNS("*", "c")).forEach((c, i) => {
      const type = c.getAttribute("t");
      const v = c.getElementsByTagNameNS("*", "v")[0]?.textContent ?? "";
      const text = type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? textOf(c) : v;
      const ref = c.getAttribute("r");
      values[ref ? columnIndex(ref) : i] = { text: text.trim(), number: (type === null || type === "n") && v !== "" };
    });
    return values;
  });

  const header = grid[0] ?? [];
  const columns = Array.from(header, (h) => CSV_COLUMNS[h?.text.toLowerCase() ?? ""] ?? null);
  const used = columns.flatMap((name, i) => (name ? [{ name, i }] : []));
  if (!used.some((c) => c.name === "price")) throw new Error('The first row needs the column headings, including "Dealer price (₹)"');

  const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = grid.slice(1).flatMap((row) => {
    const out = used.map(({ name, i }) => {
      const value = row[i];
      if (!value?.text) return "";
      if (value.number && (name === "start" || name === "end")) return fromSerial(Number(value.text));
      // Excel stores 199.99 as 199.99000000000001.
      if (value.number && name === "price") return String(Math.round(Number(value.text) * 100) / 100);
      return value.text;
    });
    // Blank rows, and rows holding only a drop-down's default, name no product.
    const names = used.some(({ name }, j) => (name === "id" || name === "sku" || name === "price") && out[j]);
    return names ? [out.map(quote).join(",")] : [];
  });
  return [used.map((c) => c.name).join(","), ...lines].join("\n");
}

// ------------------------------------------------------------------------------------------------
// Just enough zip
// ------------------------------------------------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Stored (uncompressed): these files are small, and every spreadsheet program reads them. */
function zip(files: Record<string, string>): Uint8Array {
  const encoder = new TextEncoder();
  const body: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const record = (size: number, fill: (v: DataView) => void) => {
    const bytes = new Uint8Array(size);
    fill(new DataView(bytes.buffer));
    return bytes;
  };
  for (const [name, content] of Object.entries(files)) {
    const path = encoder.encode(name);
    const data = encoder.encode(content);
    const crc = crc32(data);
    const common = (v: DataView, at: number) => {
      v.setUint16(at, 20, true); // version needed
      v.setUint16(at + 2, 0x0800, true); // UTF-8 names
      v.setUint16(at + 8, 0x21, true); // 1 January 1980
      v.setUint32(at + 10, crc, true);
      v.setUint32(at + 14, data.length, true);
      v.setUint32(at + 18, data.length, true);
      v.setUint16(at + 22, path.length, true);
    };
    const local = record(30, (v) => {
      v.setUint32(0, 0x04034b50, true);
      common(v, 4);
    });
    const central = record(46, (v) => {
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, 20, true);
      common(v, 6);
      v.setUint32(42, offset, true);
    });
    body.push(local, path, data);
    directory.push(central, path);
    offset += local.length + path.length + data.length;
  }
  const directorySize = directory.reduce((n, p) => n + p.length, 0);
  const end = record(22, (v) => {
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, directory.length / 2, true);
    v.setUint16(10, directory.length / 2, true);
    v.setUint32(12, directorySize, true);
    v.setUint32(16, offset, true);
  });
  const parts = [...body, ...directory, end];
  const out = new Uint8Array(offset + directorySize + end.length);
  parts.reduce((at, part) => (out.set(part, at), at + part.length), 0);
  return out;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const source = new ReadableStream({
    start(c) {
      c.enqueue(data.slice());
      c.close();
    },
  });
  return new Uint8Array(await new Response(source.pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
}

/** Returns a reader for the named entries of a zip file. */
async function unzip(bytes: Uint8Array): Promise<(name: string) => Promise<string | null>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("This doesn't look like an Excel (.xlsx) file");
  const entries = new Map<string, { method: number; size: number; at: number }>();
  let p = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const nameLength = view.getUint16(p + 28, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    entries.set(name, { method: view.getUint16(p + 10, true), size: view.getUint32(p + 20, true), at: view.getUint32(p + 42, true) });
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return async (name) => {
    const entry = entries.get(name);
    if (!entry) return null;
    const start = entry.at + 30 + view.getUint16(entry.at + 26, true) + view.getUint16(entry.at + 28, true);
    const data = bytes.subarray(start, start + entry.size);
    return decoder.decode(entry.method === 0 ? data : await inflate(data));
  };
}
