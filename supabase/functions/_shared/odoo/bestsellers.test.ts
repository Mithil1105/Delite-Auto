import { describe, expect, it, vi } from "vitest";
import { findBestSellers, rankSales, salesDomain, type SalesGroup } from "./bestsellers";

const row = (id: number, qty: number): SalesGroup => ({ product_tmpl_id: [id, `p${id}`], product_uom_qty: qty });

describe("rankSales", () => {
  it("orders by units sold and drops what was returned or not a product", () => {
    expect(rankSales([row(1, 2), row(2, 9), row(3, -1), row(4, 0), { product_tmpl_id: false, product_uom_qty: 50 }, row(1, 8)])).toEqual([1, 2]);
  });

  it("keeps only the top ones", () => {
    expect(rankSales(Array.from({ length: 30 }, (_, i) => row(i + 1, i + 1)), 3)).toEqual([30, 29, 28]);
  });
});

describe("findBestSellers", () => {
  const now = new Date("2026-12-11T00:00:00Z");

  it("uses the last 90 days when enough sold", async () => {
    const readSales = vi.fn(async () => Array.from({ length: 10 }, (_, i) => row(i + 1, 10 - i)));
    expect(await findBestSellers([1, 2], readSales, now)).toMatchObject({ days: 90, ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
    expect(readSales).toHaveBeenCalledTimes(1);
  });

  it("looks back a year when little sold recently", async () => {
    const readSales = vi.fn().mockResolvedValueOnce([row(1, 1)]).mockResolvedValueOnce([row(1, 1), row(2, 5)]);
    expect(await findBestSellers([1, 2], readSales, now)).toEqual({ days: 365, ids: [2, 1] });
  });

  it("asks only about confirmed sales of listed products", () => {
    expect(salesDomain([5, 6], new Date("2026-09-12T10:00:00Z"))).toEqual([
      ["state", "not in", ["draft", "sent", "cancel"]],
      ["date", ">=", "2026-09-12 00:00:00"],
      ["product_tmpl_id", "in", [5, 6]],
    ]);
  });
});
