import { describe, expect, it, vi } from "vitest";
import { getProductsByIds } from "./client";
import type { CatalogService, PagedProductQuery } from "../../services/catalog/types";
import type { Product } from "../../data/types";

/** Like the real function: it reads only the first 60 ids and returns at most 60 products. */
function fakeService() {
  const getProductsPage = vi.fn(async (q: PagedProductQuery) => {
    const items = (q.ids ?? []).slice(0, 60).map((id) => ({ odooId: id, price: 1000 - id, name: `p${id}` }) as Product);
    return { items: items.slice(0, q.pageSize), page: q.page, pageSize: q.pageSize, total: items.length, totalPages: 1 };
  });
  return { service: { getProductsPage } as unknown as CatalogService, getProductsPage };
}

const ids = Array.from({ length: 130 }, (_, i) => i + 1);

describe("getProductsByIds", () => {
  it("passes a short list straight to the server", async () => {
    const { service, getProductsPage } = fakeService();
    await getProductsByIds(service, { page: 2, pageSize: 9, ids: ids.slice(0, 20) });
    expect(getProductsPage).toHaveBeenCalledTimes(1);
    expect(getProductsPage).toHaveBeenCalledWith({ page: 2, pageSize: 9, ids: ids.slice(0, 20) });
  });

  it("asks only for the current page of a long list when nothing filters or sorts it", async () => {
    const { service, getProductsPage } = fakeService();
    const result = await getProductsByIds(service, { page: 3, pageSize: 9, ids, sort: "relevance" });
    expect(getProductsPage).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ page: 3, total: 130, totalPages: 15 });
    expect(result.items.map((p) => p.odooId)).toEqual(ids.slice(18, 27));
  });

  it("does not drop products past the first 60 ids, and sorts across batches", async () => {
    const { service, getProductsPage } = fakeService();
    const result = await getProductsByIds(service, { page: 1, pageSize: 9, ids, sort: "price-asc" });
    expect(getProductsPage).toHaveBeenCalledTimes(3);
    expect(result.total).toBe(130);
    expect(result.totalPages).toBe(15);
    expect(result.items[0].odooId).toBe(130); // the cheapest one, from the last batch

    const second = await getProductsByIds(service, { page: 2, pageSize: 9, ids, sort: "price-asc" });
    expect(second.items[0].odooId).toBe(121);
    expect(getProductsPage).toHaveBeenCalledTimes(3); // the batches were not fetched again
  });
});
