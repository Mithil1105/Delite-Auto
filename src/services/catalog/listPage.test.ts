import { describe, expect, it } from "vitest";
import type { SearchIndexItem } from "../../../supabase/functions/_shared/odoo/searchIndexTypes";
import { pageFromList } from "./listPage";

const p = (id: number, name: string, price: number, c: number[], skus: string[] = []): SearchIndexItem => ({ id, name, price, c, skus, slug: `x--${id}`, detail: null, v: "" });
const list = [p(3, "Creta Mats", 300, [1, 25, 59], ["CM-3"]), p(1, "Horn", 900, [2, 24]), p(2, "activa mats", 100, [1, 2, 25])];
const ids = (q: Partial<Parameters<typeof pageFromList>[1]>) => pageFromList(list, { page: 1, pageSize: 9, ...q }).rows.map((r) => r.id);

describe("shop pages from the list in the browser", () => {
  it("filters by vehicle, brand, category and search together", () => {
    expect(ids({ vehicle: "car" })).toEqual([2, 3]);
    expect(ids({ vehicle: "bike", brandCategoryId: 25 })).toEqual([2]);
    expect(ids({ categoryId: 59 })).toEqual([3]);
    expect(ids({ q: "MATS creta" })).toEqual([3]);
    expect(ids({ q: "cm-3" })).toEqual([3]);
    expect(ids({ categoryId: 11 })).toEqual([]);
  });
  it("sorts and pages, and leaves the list itself as it was", () => {
    expect(ids({})).toEqual([1, 2, 3]);
    expect(ids({ sort: "price-asc" })).toEqual([2, 3, 1]);
    expect(ids({ sort: "price-desc" })).toEqual([1, 3, 2]);
    expect(ids({ sort: "name" })).toEqual([2, 3, 1]);
    expect(pageFromList(list, { page: 2, pageSize: 2 })).toMatchObject({ rows: [{ id: 3 }], total: 3, totalPages: 2, page: 2 });
    expect(list.map((x) => x.id)).toEqual([3, 1, 2]);
  });
});
