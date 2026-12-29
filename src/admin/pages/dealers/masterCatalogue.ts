// The whole published catalogue, loaded once, so "Add products" can search and filter it on screen.
import { useEffect, useState } from "react";
import { matchesSearch, searchWords } from "../../../../supabase/functions/_shared/search";
import { fetchCatalogPage } from "../../../services/catalog/supabaseCatalogService";
import { adminDealers, type GridRow, type MasterProduct } from "./adminDealerApi";

export type PickerProduct = MasterProduct & { company: string | null };

/** Filter value for products that have no company. */
export const NO_COMPANY = "(none)";
const PAGES_AT_ONCE = 2;
/** Odoo refuses bursts of requests, so a failed page is tried again after a pause. */
const RETRY_WAITS_MS = [800, 2500];

type CatalogItem = Awaited<ReturnType<typeof fetchCatalogPage>>["items"][number];

function toPickerProduct(p: CatalogItem): PickerProduct {
  return {
    templateId: p.odooTemplateId,
    name: p.name.trim(),
    sku: p.sku ?? null,
    imageUrl: p.primaryImage || null,
    company: p.brand?.name ?? null,
    variants: p.variants.map((v) => ({
      variantId: v.odooVariantId,
      sku: v.sku ?? null,
      name: v.name,
      attributes: v.attributes,
      publicPricePaise: Math.round(v.price * 100),
      purchasable: v.purchasable && p.purchasable,
      assigned: false,
    })),
  };
}

/** Some products only name their company in the title, e.g. "Socket set ( Wurth )". */
function fillCompanies(products: PickerProduct[]): PickerProduct[] {
  const known = [...new Set(products.flatMap((p) => (p.company ? [p.company] : [])))];
  const inTitle = known.map((c) => ({ c, re: new RegExp(`\\(\\s*${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\)`, "i") }));
  return products.map((p) => (p.company ? p : { ...p, company: inTitle.find((k) => k.re.test(p.name))?.c ?? null }));
}

/** The first products arrive after one request; the rest follow in the background. */
export function useMasterCatalogue() {
  const [state, setState] = useState<{ products: PickerProduct[]; total: number; done: boolean; failed: boolean }>({ products: [], total: 0, done: false, failed: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const items: CatalogItem[] = [];
    const show = (total: number, done: boolean) => {
      if (!cancelled) setState({ products: fillCompanies(items.map(toPickerProduct)), total, done, failed: false });
    };
    const page = (n: number, tries = 0): ReturnType<typeof fetchCatalogPage> =>
      fetchCatalogPage(n).catch((err) => {
        if (tries >= RETRY_WAITS_MS.length) throw err;
        return new Promise((r) => setTimeout(r, RETRY_WAITS_MS[tries])).then(() => page(n, tries + 1));
      });
    setState((s) => ({ ...s, done: false, failed: false }));
    (async () => {
      const first = await page(1);
      items.push(...first.items);
      show(first.total, first.totalPages <= 1);
      for (let from = 2; from <= first.totalPages && !cancelled; from += PAGES_AT_ONCE) {
        const numbers = Array.from({ length: Math.min(PAGES_AT_ONCE, first.totalPages - from + 1) }, (_, i) => from + i);
        for (const res of await Promise.all(numbers.map((n) => page(n)))) items.push(...res.items);
        show(first.total, from + PAGES_AT_ONCE > first.totalPages);
      }
    })().catch(() => {
      if (!cancelled) setState((s) => ({ ...s, done: true, failed: true }));
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

/** Every product of a dealer (database only). The first page tells how many there are; the rest load together. */
export async function allAssigned(dealerId: string, query: { filter?: string; q?: string } = {}): Promise<GridRow[]> {
  const load = (page: number) => adminDealers.catalog({ dealerId, ...query, live: false, page, pageSize: 200 });
  const first = await load(1);
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) => load(i + 2)));
  return [first, ...rest].flatMap((res) => res.rows);
}

/** Variants this dealer already has (database only, no Odoo call). */
export async function assignedVariantIds(dealerId: string): Promise<Set<number>> {
  return new Set((await allAssigned(dealerId)).map((row) => row.variantId));
}

export const fullyAdded = (p: PickerProduct) => p.variants.every((v) => v.assigned);

/** The app's usual word search, except that a typed number is not found inside a longer one ("9" is not "609"). */
export function matchesText(names: (string | null | undefined)[], skus: (string | null | undefined)[], q: string): boolean {
  return searchWords(q).every((word) => {
    if (!/^\d+(\.\d+)?$/.test(word)) return matchesSearch([...names, ...skus], word);
    const whole = new RegExp(`(?<!\\d)(?<!\\d\\.)${word.replace(".", "\\.")}(?!\\.?\\d)`);
    // Three or more digits may be part of a SKU.
    return names.some((n) => whole.test(n ?? "")) || (word.length >= 3 && matchesSearch(skus, word));
  });
}

export function filterProducts(products: PickerProduct[], f: { q: string; company: string; hideAdded: boolean }): PickerProduct[] {
  return products.filter(
    (p) =>
      (!f.company || (f.company === NO_COMPANY ? !p.company : p.company === f.company)) &&
      (!f.hideAdded || !fullyAdded(p)) &&
      matchesText([p.name, p.company], [p.sku, ...p.variants.map((v) => v.sku)], f.q)
  );
}
