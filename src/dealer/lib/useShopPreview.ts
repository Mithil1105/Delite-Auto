import { useEffect, useMemo, useRef, useState } from "react";
import type { Category, Product } from "../../data/types";
import { bandContains, buildPriceBands } from "../../lib/listing/priceBands";
import type { ProductSort } from "../../services/catalog/types";
import type { ProductVehicle } from "./productRequests";

/** One row of the shop, so the whole preview fits on a computer screen without scrolling. */
export const PER_PAGE = 4;
const FETCH = 60;

export interface ShopFilters {
  vehicle: "" | "car" | "bike";
  /** Odoo category ids, as text. */
  category: string;
  brand: string;
  /** A price band's key. */
  price: string;
  stock: "" | "in" | "out";
  sort: ProductSort;
}
export const NO_FILTERS: ShopFilters = { vehicle: "", category: "", brand: "", price: "any", stock: "", sort: "relevance" };

/** The dealer's product, as far as the filters care. */
export interface MyListing {
  name: string;
  vehicle: ProductVehicle | null;
  typeId: number | null;
  brand: string | null;
}

export type ShopItem = { mine: true } | { mine: false; product: Product };

const bands = buildPriceBands((key) => key);

/** Whether a shopper using these filters would see the dealer's product. It has no price yet, so price never hides it. */
export function matchesMine(f: ShopFilters, m: MyListing, brandName: string | undefined): boolean {
  if (f.vehicle && m.vehicle && m.vehicle !== "both" && m.vehicle !== f.vehicle) return false;
  if (f.category && String(m.typeId) !== f.category) return false;
  if (f.brand && (!m.brand || m.brand !== brandName)) return false;
  return f.stock !== "out";
}

interface Loaded {
  key: string;
  items: Product[];
  total: number;
  next: number;
}
const nothing = (key: string): Loaded => ({ key, items: [], total: Infinity, next: 1 });

/**
 * The real shop with the dealer's product placed in it. Vehicle, category, brand and sort are asked of the server, as
 * the shop page does; price and stock are checked here, so for those everything that matches is loaded first.
 */
export function useShopPreview(mine: MyListing) {
  const [start] = useState<ShopFilters>(() => (mine.typeId ? { ...NO_FILTERS, category: String(mine.typeId) } : { ...NO_FILTERS, vehicle: mine.vehicle === "both" ? "" : (mine.vehicle ?? "") }));
  const [filters, setFilters] = useState(start);
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState<Loaded>(() => nothing(""));
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(loaded);

  useEffect(() => {
    let gone = false;
    import("../../services/catalog/catalogService")
      .then((m) => m.catalogService.getCategories())
      .then((list) => !gone && setCategories(list))
      .catch(() => {}); // only the Category and Brand menus stay empty
    return () => {
      gone = true;
    };
  }, []);

  const band = bands.find((b) => b.key === filters.price) ?? bands[0];
  const checkedHere = band.key !== "any" || filters.stock !== "";
  const passes = (p: Product) => p.name !== mine.name && bandContains(band, p.price) && (filters.stock === "" || (p.purchasable !== false) === (filters.stock === "in"));
  const key = JSON.stringify([filters.vehicle, filters.category, filters.brand, filters.sort]);
  // By name, its place is only known once every name is.
  const need = checkedHere || filters.sort === "name" ? Infinity : page * PER_PAGE + 1;

  useEffect(() => {
    let gone = false;
    void (async () => {
      let got = latest.current.key === key ? latest.current : nothing(key);
      setLoading(true);
      setFailed(false);
      try {
        const { catalogService } = await import("../../services/catalog/catalogService");
        while (!gone && got.items.length < got.total && got.items.length < need) {
          const r = await catalogService.getProductsPage({ page: got.next, pageSize: FETCH, sort: filters.sort, vehicle: filters.vehicle || undefined, categoryId: Number(filters.category) || undefined, brandCategoryId: Number(filters.brand) || undefined });
          if (gone) return;
          // A type with hardly anything in it is a poor picture of the shop: open on all car or bike products instead.
          if (filters === start && filters.category && r.total < 3) return setFilters({ ...NO_FILTERS, vehicle: mine.vehicle === "both" ? "" : (mine.vehicle ?? "") });
          got = { key, items: [...got.items, ...r.items], total: r.items.length ? r.total : got.items.length, next: got.next + 1 };
          latest.current = got;
          setLoaded(got);
        }
      } catch {
        if (!gone) setFailed(true);
      }
      if (!gone) setLoading(false);
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, need, attempt]);

  const current = loaded.key === key ? loaded : null;
  const brandName = categories.find((c) => String(c.odooId) === filters.brand)?.name;
  const showsMine = matchesMine(filters, mine, brandName);
  const { list, total, minePage } = useMemo(() => {
    const items = current?.items ?? [];
    const found: ShopItem[] = items.filter(passes).map((product) => ({ mine: false, product }));
    let at = -1;
    if (showsMine) {
      at = Math.min(1, found.length);
      if (filters.sort === "name") {
        const after = found.findIndex((i) => !i.mine && i.product.name.localeCompare(mine.name) > 0);
        at = after < 0 ? found.length : after;
      }
      found.splice(at, 0, { mine: true });
    }
    const unseen = current && !checkedHere && Number.isFinite(current.total) ? Math.max(0, current.total - items.length) : 0;
    return { list: found, total: found.length + unseen, minePage: at < 0 ? null : Math.floor(at / PER_PAGE) + 1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, filters, showsMine, mine.name]);

  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const items = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  // Never "nothing found" while the answer is still coming: the last cards stay, faded.
  const waiting = loading && (!current || need === Infinity || items.length < PER_PAGE);
  const last = useRef<{ items: ShopItem[]; total: number; pages: number; minePage: number | null } | null>(null);
  if (!waiting) last.current = { items, total, pages, minePage };
  const shown = waiting && last.current ? last.current : { items, total, pages, minePage };
  return {
    filters,
    change: (part: Partial<ShopFilters>) => {
      setFilters((f) => ({ ...f, ...part }));
      setPage(1);
    },
    page,
    setPage,
    ...shown,
    categories,
    loading: waiting && !last.current,
    changing: waiting && !!last.current,
    failed,
    retry: () => setAttempt((n) => n + 1),
  };
}
export type ShopPreviewState = ReturnType<typeof useShopPreview>;
