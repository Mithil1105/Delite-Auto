/**
 * Fetches the listed product names, builds the vehicle index from them, and pages through a
 * vehicle's products. See Documentations MD/vehicle-finder.md.
 */
import { supabaseCatalogService } from "../../services/catalog/supabaseCatalogService";
import type { CatalogService, PagedProductQuery, PagedProductResult } from "../../services/catalog/types";
import type { Product } from "../../data/types";
import { buildVehicleIndex, type VehicleIndex, type VehicleProduct } from "./match";
import { CAR_MATS_CATEGORY, isCarMat } from "./mats";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";
const CACHE_KEY = "delite.vehicle-products";
/** How long a newly listed product can take to appear for a shopper who is already browsing. */
const CACHE_TTL_MS = 5 * 60 * 1000;
/** `catalog-products` returns at most this many products, and reads at most this many ids. */
const MAX_BATCH = 60;

async function fromVehicleFunction(): Promise<VehicleProduct[]> {
  const res = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/catalog-vehicles`, {
    headers: { Authorization: `Bearer ${SUPABASE_KEY}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`catalog-vehicles ${res.status}`);
  return ((await res.json()) as { products: VehicleProduct[] }).products;
}

/**
 * The slower way, through the normal product list, for when the function above is not deployed or is
 * failing. One page at a time: Odoo rate-limits bursts. It does not see Odoo "Model" values.
 */
async function fromProductList(): Promise<VehicleProduct[]> {
  const products: VehicleProduct[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const result = await supabaseCatalogService.getProductsPage({ page, pageSize: MAX_BATCH });
    totalPages = result.totalPages;
    for (const p of result.items) if (p.odooId) products.push({ id: p.odooId, name: p.name, types: p.vehicleTypes });
  }
  return products;
}

async function loadProducts(): Promise<VehicleProduct[]> {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "null") as { at: number; products: VehicleProduct[] } | null;
    if (saved && Date.now() - saved.at < CACHE_TTL_MS) return saved.products;
  } catch {
    /* no storage (private mode) or a bad entry: just fetch */
  }
  const products = await fromVehicleFunction().catch(fromProductList);
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), products }));
  } catch {
    /* fine: it is only a cache */
  }
  return products;
}

let pending: Promise<VehicleIndex> | null = null;
let pendingAt = 0;

/** One shared load for every caller on the page. */
export function loadVehicleIndex(): Promise<VehicleIndex> {
  if (!pending || Date.now() - pendingAt > CACHE_TTL_MS) {
    pendingAt = Date.now();
    pending = loadProducts().then(buildVehicleIndex);
    pending.catch(() => {
      pending = null; // a failure must not stick for the rest of the visit
    });
  }
  return pending;
}

/** Every car mat: Odoo's "Car mats" category, plus products whose name says they are one. */
export async function loadCarMatIds(service: CatalogService = supabaseCatalogService): Promise<number[]> {
  const ids = new Set<number>();
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const result = await service.getProductsPage({ page, pageSize: MAX_BATCH, categoryId: CAR_MATS_CATEGORY });
    totalPages = result.totalPages;
    for (const p of result.items) if (p.odooId) ids.add(p.odooId);
  }
  for (const p of await loadProducts()) if (isCarMat(p)) ids.add(p.id);
  // an empty list would read as "no filter" and show the whole shop
  if (ids.size === 0) throw new Error("no car mats found");
  return [...ids];
}

// the last filtered long list, so that turning its pages does not fetch every batch again
let lastLongList: { key: string; at: number; items: Product[] } | null = null;

/** `getProductsPage` for any number of ids: the server only reads the first 60 it is given. */
export async function getProductsByIds(service: CatalogService, query: PagedProductQuery): Promise<PagedProductResult> {
  const ids = query.ids ?? [];
  if (ids.length <= MAX_BATCH) return service.getProductsPage(query);

  const start = (query.page - 1) * query.pageSize;
  const paged = (items: Product[], total: number): PagedProductResult => ({
    items,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  });

  // Nothing to filter or sort: ask only for this page's ids.
  const plain = !query.q && !query.categoryId && !query.brandCategoryId && !query.fitmentValueId && !query.vehicle;
  if (plain && (!query.sort || query.sort === "relevance")) {
    const page = await service.getProductsPage({ ...query, page: 1, ids: ids.slice(start, start + query.pageSize) });
    return paged(page.items, ids.length);
  }

  const key = JSON.stringify({ ...query, page: 0 });
  if (lastLongList?.key !== key || Date.now() - lastLongList.at > CACHE_TTL_MS) {
    const items: Product[] = [];
    for (let i = 0; i < ids.length; i += MAX_BATCH) {
      const batch = await service.getProductsPage({ ...query, page: 1, pageSize: MAX_BATCH, ids: ids.slice(i, i + MAX_BATCH) });
      items.push(...batch.items);
    }
    if (query.sort === "price-asc") items.sort((a, b) => a.price - b.price);
    if (query.sort === "price-desc") items.sort((a, b) => b.price - a.price);
    if (query.sort === "name") items.sort((a, b) => a.name.localeCompare(b.name));
    lastLongList = { key, at: Date.now(), items };
  }
  return paged(lastLongList.items.slice(start, start + query.pageSize), lastLongList.items.length);
}
