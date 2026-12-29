import { describe, expect, it } from "vitest";
import { searchIndexAge, toSearchIndexItems } from "./searchIndex.ts";

describe("search index", () => {
  it("keeps only what the search bar needs, with variant SKUs and the brand before other categories", () => {
    const row = { list_price: 1500, product_variant_count: 1, write_date: "2026-08-01 06:48:53" };
    const items = toSearchIndexItems(
      [{ ...row, id: 10, name: "Activa Set of 3", default_code: "A-1", public_categ_ids: [2, 25], product_variant_count: 2, compare_list_price: 1800 }, { ...row, id: 11, name: "Horn", default_code: false, public_categ_ids: [], compare_list_price: 1000 }],
      [{ id: 1, default_code: "A-1", product_tmpl_id: [10, "x"] }, { id: 2, default_code: "A-2", product_tmpl_id: [10, "x"] }, { id: 3, default_code: "Z", product_tmpl_id: [99, "x"] }],
      new Map([[2, "BIKE"], [25, "4N"]]),
      new Set([11])
    );
    expect(items).toEqual([
      { id: 10, slug: "activa-set-of-3--10", name: "Activa Set of 3", skus: ["A-1", "A-2"], detail: "4N", price: 1500, v: "2026-08-01-06-48-53", c: [2, 25], m: 1800, n: 2 },
      { id: 11, slug: "horn--11", name: "Horn", skus: [], detail: null, price: 1500, v: "2026-08-01-06-48-53", c: [], y: 1 },
    ]);
  });
  it("uses a stored copy for 3 minutes, then renews it behind the answer, and never uses one older than 30", () => {
    const now = 100 * 60_000;
    expect([undefined, now - 60_000, now - 10 * 60_000, now - 30 * 60_000].map((at) => searchIndexAge(at, now))).toEqual(["expired", "fresh", "old", "expired"]);
  });
});
