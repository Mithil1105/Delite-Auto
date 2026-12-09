// The rules for "Edit selected": which grid boxes change on which products, and which products are skipped.
// Pure on purpose, so every rule can be tested. Nothing here saves anything: the result becomes unsaved
// edits in the grid, which the admin reviews before Save draft and Publish.
import { rupeesToPaise } from "../../../../supabase/functions/_shared/dealer/pricing";
import type { GridRow, TaxBasis } from "./adminDealerApi";
import { bulkPrice, type BulkMode } from "./BulkPricing";

/** What a row's boxes hold (price in rupees as text, tax basis, dates as yyyy-mm-dd). */
export interface GridEdit {
  price: string;
  basis: TaxBasis;
  from: string;
  to: string;
}

export type PriceChange = { mode: "leave" } | { mode: "set"; rupees: number } | { mode: BulkMode; value: number };
export type DateChange = { mode: "leave" } | { mode: "set"; day: string } | { mode: "clear" };

export interface BulkFields {
  price: PriceChange;
  basis: TaxBasis | "leave";
  from: DateChange;
  to: DateChange;
}

export interface BulkPlan<R = GridRow> {
  /** Products whose boxes change, with the boxes' new contents. */
  edits: { row: R; edit: GridEdit }[];
  /** Products that already say what was asked. */
  unchanged: number;
  skipped: {
    /** The change needs a price and the product has none (tax, dates and % / ₹ changes). */
    noPrice: number;
    /** The new price would be zero or less. */
    zeroPrice: number;
    /** Until would not be after From. */
    badDates: number;
  };
}

export const nothingToChange = (f: BulkFields): boolean => f.price.mode === "leave" && f.basis === "leave" && f.from.mode === "leave" && f.to.mode === "leave";

const toPaise = (text: string): number | null => {
  const rupees = Number(text.replace(/,/g, ""));
  return Number.isFinite(rupees) && rupees > 0 ? rupeesToPaise(rupees) : null;
};

const same = (a: GridEdit, b: GridEdit): boolean => Number(a.price || 0) === Number(b.price || 0) && a.basis === b.basis && a.from === b.from && a.to === b.to;

/** `R` is a grid row or an import-preview row: the rules only need what its boxes hold. */
export function planBulkEdit<R>(rows: R[], current: (row: R) => GridEdit, fields: BulkFields): BulkPlan<R> {
  const plan: BulkPlan<R> = { edits: [], unchanged: 0, skipped: { noPrice: 0, zeroPrice: 0, badDates: 0 } };
  if (nothingToChange(fields)) return plan;
  const needsPrice = fields.basis !== "leave" || fields.from.mode !== "leave" || fields.to.mode !== "leave";

  for (const row of rows) {
    const now = current(row);
    const nowPaise = toPaise(now.price);

    let price = now.price;
    let paise = nowPaise;
    if (fields.price.mode === "set") {
      paise = rupeesToPaise(fields.price.rupees);
      price = (paise / 100).toFixed(2);
    } else if (fields.price.mode !== "leave") {
      if (nowPaise === null) {
        plan.skipped.noPrice += 1;
        continue;
      }
      const next = bulkPrice(nowPaise, fields.price.mode, fields.price.value);
      if (next === null) {
        plan.skipped.zeroPrice += 1;
        continue;
      }
      paise = next;
      price = (next / 100).toFixed(2);
    }
    // Tax and dates belong to a price, so a product with no price cannot take them.
    if (needsPrice && paise === null) {
      plan.skipped.noPrice += 1;
      continue;
    }

    const from = fields.from.mode === "set" ? fields.from.day : fields.from.mode === "clear" ? "" : now.from;
    const to = fields.to.mode === "set" ? fields.to.day : fields.to.mode === "clear" ? "" : now.to;
    if (from && to && to <= from) {
      plan.skipped.badDates += 1;
      continue;
    }

    const edit: GridEdit = { price, basis: fields.basis === "leave" ? now.basis : fields.basis, from, to };
    if (same(edit, now)) plan.unchanged += 1;
    else plan.edits.push({ row, edit });
  }
  return plan;
}
