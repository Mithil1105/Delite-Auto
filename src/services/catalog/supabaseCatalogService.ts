import { fastPhoto } from "../../lib/photo";
import { classifyCategoryId, VEHICLE_TYPE_CATEGORY_IDS } from "../../../supabase/functions/_shared/odoo/categories";
import type { SearchIndex, SearchIndexItem } from "../../../supabase/functions/_shared/odoo/searchIndexTypes";
import { pageFromList } from "./listPage";
import type { CatalogService, PagedProductQuery, PagedProductResult, ProductListQuery, SearchProduct } from "./types";
import type { Category, Product, ProductDetail, ProductMedia, ProductVariant, ProductVideo, Vehicle } from "../../data/types";
import { videosFirst } from "../../lib/media/videosFirst";
import { cached } from "../../lib/swrCache";

/**
 * Real Odoo catalog data via Supabase Edge Functions (`supabase/functions/catalog-*`) — the
 * production transport. React never talks to Odoo directly and never sees raw Odoo field names;
 * this file's only job is mapping the normalized `CatalogProduct` DTO those functions return onto
 * the frontend's existing `Product`/`ProductDetail`/`Category` shapes. See
 * Documentations MD/odoo-real-catalog.md for the full DTO reference and the deliberate gaps
 * (brandSlug/categorySlug are "" here — real Odoo brands/categories are id-based, not the static
 * slug sets `src/data/brands.ts`/`src/data/categories.ts` use for the mock catalog).
 */

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";

interface CatalogCategoryRef {
  id: number;
  name: string;
}

interface CatalogFitment {
  id: number;
  label: string;
}

interface CatalogAttribute {
  attributeId: number;
  attributeName: string;
  values: { id: number; label: string }[];
}

interface CatalogVariantDto {
  odooVariantId: number;
  sku?: string;
  name: string;
  price: number;
  attributes: { attribute: string; value: string }[];
  catalogActive: boolean;
  inventoryQuantity: number;
  inventoryTracked: boolean;
  inStock: boolean;
  purchasable: boolean;
}

interface CatalogMediaItemDto {
  id: string;
  url: string;
  alt: string;
  /** Odoo "Video URL" gallery entry, normalised by the catalog function (YouTube/Vimeo/other). */
  video?: ProductVideo;
}

interface CatalogProductDto {
  id: string;
  odooTemplateId: number;
  slug: string;
  name: string;
  sku?: string;
  price: number;
  mrp: number | null;
  description?: string;
  categoryIds: number[];
  categories: CatalogCategoryRef[];
  brand: { id: number; name: string } | null;
  vehicleTypes: ("car" | "bike")[];
  fitment: CatalogFitment[];
  attributes: CatalogAttribute[];
  variants: CatalogVariantDto[];
  primaryImage: string;
  hasVideo?: boolean;
  media: CatalogMediaItemDto[];
  catalogActive: boolean;
  purchasable: boolean;
  stockSummary: { totalOnHand: number; anyVariantInStock: boolean; anyVariantPurchasable: boolean };
  websitePublished: boolean;
}

interface CatalogListResponseDto {
  items: CatalogProductDto[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface CatalogCategoryDto {
  id: number;
  name: string;
  role: "vehicle" | "brand" | "other";
  productCount?: number;
  imageUrl?: string;
}

async function callFunction<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T> {
  const url = new URL(`${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  return cached(
    `catalog:${path}?${url.searchParams.toString()}`,
    async () => {
      const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${SUPABASE_KEY}` } });
      if (!res.ok) throw new Error(`Catalog request failed: ${res.status} ${url.pathname}`);
      return (await res.json()) as T;
    },
    CACHE_AGE[path] ?? CACHE_AGE["catalog-products"]
  );
}

/** One page of the raw catalogue (variants included), for the admin's dealer product picker. */
export function fetchCatalogPage(page: number) {
  return callFunction<CatalogListResponseDto>("catalog-products", { page, pageSize: 60, sort: "name" });
}

const MINUTE = 60_000;
// Stock and price shown from cache are display only; checkout is priced and checked by the server.
const CACHE_AGE: Record<string, { freshMs: number; maxAgeMs: number }> = {
  "catalog-products": { freshMs: 2 * MINUTE, maxAgeMs: 30 * MINUTE },
  "catalog-product-detail": { freshMs: MINUTE / 2, maxAgeMs: 10 * MINUTE },
  "catalog-search": { freshMs: 2 * MINUTE, maxAgeMs: 30 * MINUTE },
  "catalog-categories": { freshMs: 10 * MINUTE, maxAgeMs: 24 * 60 * MINUTE },
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** vehicleTypes.length===0 is genuinely unclassified — "unknown", never silently "universal". Both tags present is a real dual claim, so "universal" there is honest, not fabricated. */
function deriveVehicle(vehicleTypes: ("car" | "bike")[]): Vehicle {
  if (vehicleTypes.length === 0) return "unknown";
  if (vehicleTypes.length === 2) return "universal";
  return vehicleTypes[0];
}

function mapVariant(v: CatalogVariantDto): ProductVariant {
  return {
    id: String(v.odooVariantId),
    label: v.attributes.length > 0 ? v.attributes.map((a) => a.value).join(" / ") : v.name,
    sku: v.sku,
    price: v.price,
    purchasable: v.purchasable,
    odooVariantId: v.odooVariantId,
    attributes: v.attributes.length > 0 ? v.attributes : undefined,
    catalogActive: v.catalogActive,
    inventoryQuantity: v.inventoryQuantity,
    inventoryTracked: v.inventoryTracked,
    inStock: v.inStock,
  };
}

function mapProduct(dto: CatalogProductDto): Product {
  return {
    id: dto.id,
    slug: dto.slug,
    name: dto.name,
    // No meaningful single slug in Odoo's flat, multi-tag category model — `categories`/`brand`
    // below are the real source of truth for Odoo-backed products; these stay "" (not
    // fabricated) so legacy slug-keyed lookups (src/data/brands.ts, src/data/categories.ts) just
    // no-op instead of silently matching the wrong static entry.
    brandSlug: "",
    categorySlug: "",
    vehicle: deriveVehicle(dto.vehicleTypes),
    price: dto.price,
    mrp: dto.mrp ?? undefined,
    icon: "Package",
    description: dto.description ?? "",
    specs: [],
    purchasable: dto.purchasable,
    odooId: dto.odooTemplateId,
    sku: dto.sku,
    variantCount: dto.variants.length,
    vehicleTypes: dto.vehicleTypes,
    brand: dto.brand,
    categories: dto.categories,
    primaryImage: fastPhoto(dto.primaryImage, "image_512"),
    hasVideo: dto.hasVideo === true,
  };
}

function mapProductDetail(dto: CatalogProductDto): ProductDetail {
  const media: ProductMedia[] = dto.media.map((m): ProductMedia =>
    m.video ? { id: m.id, type: "video", src: fastPhoto(m.url), alt: m.alt, thumbnail: fastPhoto(m.url), video: m.video } : { id: m.id, type: "image", src: fastPhoto(m.url), alt: m.alt }
  );
  // Product pages show a product's video first (see lib/media/videosFirst.ts).
  const orderedMedia = videosFirst(media);
  return {
    ...mapProduct(dto),
    media: orderedMedia,
    variants: dto.variants.length > 0 ? dto.variants.map(mapVariant) : undefined,
    fitment: dto.fitment,
    productAttributes: dto.attributes,
  };
}

function mapCategory(dto: CatalogCategoryDto): Category {
  return { slug: slugify(dto.name), name: dto.name, vehicle: "unknown", odooId: dto.id, role: dto.role, productCount: dto.productCount, imageUrl: fastPhoto(dto.imageUrl) };
}

// Session-lifetime cache + in-flight dedup: categories change rarely, and every caller
// (Home/Shop/Brands/AdminCategoryPicker) was previously firing its own independent
// catalog-categories request. Confirmed live this was also the single biggest contributor to
// homepage first-paint latency — Home's category-strip resolution only fired this call once its
// own, unrelated merchandising CMS fetch resolved, serializing an otherwise-independent request
// behind it. Home.tsx now calls getCategories() eagerly at the top of the component (fire and
// forget) specifically to kick this cache off as early as possible; every later caller within the
// same page session — including that same category-strip resolution — reuses the same
// promise/result instead of issuing a second request. Performance pass, 2026-10-13 — see
// Documentations MD/storefront-performance-2026-10.md.
let categoriesPromise: Promise<Category[]> | null = null;
function loadCategories(): Promise<Category[]> {
  if (!categoriesPromise) {
    categoriesPromise = callFunction<{ categories: CatalogCategoryDto[] }>("catalog-categories")
      .then((data) => data.categories.map(mapCategory))
      .catch((err) => {
        categoriesPromise = null; // a transient failure shouldn't poison every later caller for the rest of the session
        throw err;
      });
  }
  return categoriesPromise;
}

// v: browsers may still hold the older list, which had no categories.
const loadList = () => callFunction<SearchIndex>("catalog-search", { v: 2 });
/** When the list takes longer than this, the shop asks the server for just its page instead. */
const LIST_WAIT_MS = 1500;

/** A list row as the Product that catalog-products gives for it. */
function productFromList(row: SearchIndexItem, names: Record<string, string>): Product {
  const categories = row.c.map((id) => ({ id, name: names[id] ?? `Category ${id}` }));
  const vehicleTypes = (["car", "bike"] as const).filter((v) => row.c.includes(VEHICLE_TYPE_CATEGORY_IDS[v]));
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    brandSlug: "",
    categorySlug: "",
    vehicle: deriveVehicle(vehicleTypes),
    price: row.price,
    mrp: row.m,
    icon: "Package",
    description: "",
    specs: [],
    purchasable: true, // published, and stock is not tracked (STORE_INVENTORY_TRACKED)
    odooId: row.id,
    sku: row.skus[0],
    variantCount: row.n ?? 1,
    vehicleTypes,
    brand: categories.find((c) => classifyCategoryId(c.id) === "brand") ?? null,
    categories,
    primaryImage: fastPhoto(`${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/catalog-media?model=product.template&id=${row.id}&field=image_512${row.v ? `&v=${row.v}` : ""}`),
    hasVideo: row.y === 1,
  };
}

// The list is asked for on every letter; it is only rebuilt when a new one arrived.
let searchSource: unknown = null;
let searchProducts: SearchProduct[] = [];

export const supabaseCatalogService: CatalogService = {
  async getProducts(query: ProductListQuery = {}) {
    const page = await supabaseCatalogService.getProductsPage({ page: 1, pageSize: query.limit ?? 100 });
    return page.items;
  },

  async getProductsPage(query: PagedProductQuery): Promise<PagedProductResult> {
    // Filters, sorting and pages come from the list in the browser. Chosen ids and fitment still ask the server.
    if (!query.ids?.length && query.fitmentValueId === undefined) {
      const list = await Promise.race([
        loadList().catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), LIST_WAIT_MS)),
      ]);
      if (list?.names) {
        const { rows, ...page } = pageFromList(list.items, query);
        return { ...page, items: rows.map((row) => productFromList(row, list.names)) };
      }
    }
    const data = await callFunction<CatalogListResponseDto>("catalog-products", {
      page: query.page,
      pageSize: query.pageSize,
      q: query.q,
      category: query.categoryId,
      vehicle: query.vehicle,
      brand: query.brandCategoryId,
      fitment: query.fitmentValueId,
      ids: query.ids && query.ids.length > 0 ? query.ids.join(",") : undefined,
      sort: query.sort,
    });
    return { items: data.items.map(mapProduct), page: data.page, pageSize: data.pageSize, total: data.total, totalPages: data.totalPages };
  },

  async getProductBySlug(slug: string) {
    try {
      const dto = await callFunction<CatalogProductDto>("catalog-product-detail", { slug });
      return mapProductDetail(dto);
    } catch {
      return null;
    }
  },

  async getCategories() {
    return loadCategories();
  },

  async getSearchProducts(): Promise<SearchProduct[]> {
    const { items } = await loadList();
    if (items !== searchSource) {
      searchSource = items;
      const media = `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/catalog-media?model=product.template`;
      searchProducts = items.map(({ v, ...p }) => ({ ...p, imageUrl: fastPhoto(`${media}&id=${p.id}&field=image_128${v ? `&v=${v}` : ""}`) }));
    }
    return searchProducts;
  },

  async getRelatedProducts(product: Product, count = 4) {
    if (!product.categories || product.categories.length === 0) return [];
    // Odoo has no single "primary category" — use the first real category tag as a best-effort
    // related-products signal; the shared recommendation engine (useRecommendations) is the real
    // relevance mechanism, this is only the raw candidate fetch a fallback caller might use.
    const categoryId = product.categories[0].id;
    const page = await supabaseCatalogService.getProductsPage({ page: 1, pageSize: count + 1, categoryId });
    return page.items.filter((p) => p.id !== product.id).slice(0, count);
  },
};
