// The rules of "Edit selected": what changes on which products, and what is skipped.
import { describe, expect, it } from "vitest";
import type { GridRow } from "./adminDealerApi";
import { nothingToChange, planBulkEdit, type BulkFields, type GridEdit } from "./bulkEdit";

const row = (id: number): GridRow => ({ variantId: id, name: `Product ${id}` }) as GridRow;
const boxes: Record<number, GridEdit> = {
  1: { price: "100.00", basis: "exclusive", from: "", to: "" },
  2: { price: "200.00", basis: "inclusive", from: "2026-12-01", to: "2026-12-31" },
  3: { price: "", basis: "exclusive", from: "", to: "" }, // no price yet
};
const current = (r: GridRow) => boxes[r.variantId];
const leave: BulkFields = { price: { mode: "leave" }, basis: "leave", from: { mode: "leave" }, to: { mode: "leave" } };
const rows = [row(1), row(2), row(3)];

describe("planBulkEdit", () => {
  it("changes nothing when every field says leave as is", () => {
    expect(nothingToChange(leave)).toBe(true);
    expect(planBulkEdit(rows, current, leave).edits).toEqual([]);
  });

  it("sets the same dates on every product that has a price, and keeps their prices", () => {
    const plan = planBulkEdit(rows, current, { ...leave, from: { mode: "set", day: "2026-11-01" }, to: { mode: "set", day: "2026-11-15" } });
    expect(plan.edits.map((e) => e.row.variantId)).toEqual([1, 2]);
    expect(plan.edits[0].edit).toEqual({ price: "100.00", basis: "exclusive", from: "2026-11-01", to: "2026-11-15" });
    expect(plan.edits[1].edit).toMatchObject({ price: "200.00", basis: "inclusive", from: "2026-11-01", to: "2026-11-15" });
    expect(plan.skipped).toEqual({ noPrice: 1, zeroPrice: 0, badDates: 0 });
  });

  it("clears one date and leaves the other alone", () => {
    const plan = planBulkEdit([row(2)], current, { ...leave, to: { mode: "clear" } });
    expect(plan.edits[0].edit).toMatchObject({ from: "2026-12-01", to: "" });
  });

  it("sets the tax basis, and counts a product that already has it as unchanged", () => {
    const plan = planBulkEdit(rows, current, { ...leave, basis: "inclusive" });
    expect(plan.edits.map((e) => e.row.variantId)).toEqual([1]);
    expect(plan.unchanged).toBe(1);
  });

  it("sets an exact price, even where there was none (and then tax and dates can apply)", () => {
    const plan = planBulkEdit(rows, current, { ...leave, price: { mode: "set", rupees: 150 }, basis: "inclusive" });
    expect(plan.edits).toHaveLength(3);
    expect(plan.edits[2].edit).toEqual({ price: "150.00", basis: "inclusive", from: "", to: "" });
    expect(plan.skipped.noPrice).toBe(0);
  });

  it("raises and lowers by percent or rupees from each product's own price, skipping products with no price", () => {
    const up = planBulkEdit(rows, current, { ...leave, price: { mode: "percentUp", value: 10 } });
    expect(up.edits.map((e) => e.edit.price)).toEqual(["110.00", "220.00"]);
    expect(up.skipped.noPrice).toBe(1);
    const down = planBulkEdit([row(1)], current, { ...leave, price: { mode: "amountDown", value: 30 } });
    expect(down.edits[0].edit.price).toBe("70.00");
  });

  it("skips a product whose price would drop to zero, and one whose Until is not after From", () => {
    const zero = planBulkEdit([row(1)], current, { ...leave, price: { mode: "amountDown", value: 100 } });
    expect(zero.edits).toEqual([]);
    expect(zero.skipped.zeroPrice).toBe(1);
    const dates = planBulkEdit([row(1), row(2)], current, { ...leave, from: { mode: "set", day: "2027-01-10" } });
    expect(dates.edits.map((e) => e.row.variantId)).toEqual([1]);
    expect(dates.skipped.badDates).toBe(1);
  });
});
