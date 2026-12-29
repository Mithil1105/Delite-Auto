import { matchesSearch } from "../../../supabase/functions/_shared/search";
import { VEHICLE_TYPE_CATEGORY_IDS } from "../../../supabase/functions/_shared/odoo/categories";
import type { SearchIndexItem } from "../../../supabase/functions/_shared/odoo/searchIndexTypes";
import type { PagedProductQuery } from "./types";

const MAX_PAGE_SIZE = 60; // as in catalog-products

const ORDER: Record<string, (a: SearchIndexItem, b: SearchIndexItem) => number> = {
  relevance: (a, b) => a.id - b.id,
  "price-asc": (a, b) => a.price - b.price,
  "price-desc": (a, b) => b.price - a.price,
  name: (a, b) => a.name.localeCompare(b.name),
};

/** The same filters, order and pages as the server's catalog-products, worked out from the whole list in the browser. */
export function pageFromList(items: SearchIndexItem[], q: PagedProductQuery) {
  const wanted = [q.categoryId, q.brandCategoryId, q.vehicle && VEHICLE_TYPE_CATEGORY_IDS[q.vehicle]].filter((id): id is number => id !== undefined);
  const found = items
    .filter((p) => wanted.every((id) => p.c.includes(id)) && matchesSearch([p.name, ...p.skus], q.q ?? ""))
    .sort(ORDER[q.sort ?? "relevance"]);
  const pageSize = Math.min(MAX_PAGE_SIZE, q.pageSize);
  return { rows: found.slice((q.page - 1) * pageSize, q.page * pageSize), page: q.page, pageSize, total: found.length, totalPages: Math.max(1, Math.ceil(found.length / pageSize)) };
}
