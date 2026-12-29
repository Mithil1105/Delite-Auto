// Every product on the website, with only what the search bar and a shop card need.
// The browser loads it once, then searches and filters in it, so neither waits for Odoo.
// See Documentations MD/search-speed.md and filter-speed.md.

import { buildStableSlug, CATALOG_ELIGIBILITY_DOMAIN, classifyCategoryId, getCategoryNameMap, sanitizeMediaVersion } from "./catalog.ts";
import { odooSearchRead, type OdooConfig } from "./client.ts";
import type { SearchIndex, SearchIndexItem } from "./searchIndexTypes.ts";
import { fetchTemplateIdsWithVideo, searchTemplates } from "./fetch.ts";

export type { SearchIndex, SearchIndexItem };

interface TemplateRow {
  id: number;
  name: string;
  default_code: string | false;
  list_price: number;
  public_categ_ids: number[];
  write_date: string;
  product_variant_count: number;
  compare_list_price?: number | false;
}
interface VariantRow {
  id: number;
  default_code: string | false;
  product_tmpl_id: [number, string] | false;
}

export function toSearchIndexItems(templates: TemplateRow[], variants: VariantRow[], categoryNames: Map<number, string>, withVideo: Set<number>): SearchIndexItem[] {
  const skus = new Map<number, Set<string>>();
  for (const t of templates) skus.set(t.id, new Set(t.default_code ? [t.default_code] : []));
  for (const v of variants) if (v.product_tmpl_id && v.default_code) skus.get(v.product_tmpl_id[0])?.add(v.default_code);
  return templates.map((t) => {
    const named = (t.public_categ_ids ?? []).filter((id) => categoryNames.has(id));
    const shown = named.find((id) => classifyCategoryId(id) === "brand") ?? named[0];
    return {
      id: t.id,
      slug: buildStableSlug(t.name, t.id),
      name: t.name,
      skus: [...skus.get(t.id)!],
      detail: shown === undefined ? null : categoryNames.get(shown)!,
      price: t.list_price,
      v: sanitizeMediaVersion(t.write_date ?? ""),
      c: t.public_categ_ids ?? [],
      ...(t.compare_list_price && t.compare_list_price > t.list_price ? { m: t.compare_list_price } : {}),
      ...(t.product_variant_count > 1 ? { n: t.product_variant_count } : {}),
      ...(withVideo.has(t.id) ? { y: 1 as const } : {}),
    };
  });
}

/** Three reads, one after another: this Odoo refuses many calls at once. */
export async function buildSearchIndex(config: OdooConfig): Promise<SearchIndex> {
  const at = Date.now();
  const names = await getCategoryNameMap(config);
  const templates = await searchTemplates<TemplateRow>(config, CATALOG_ELIGIBILITY_DOMAIN, ["id", "name", "default_code", "list_price", "public_categ_ids", "product_variant_count", "write_date"], { order: "id asc" });
  const variants = await odooSearchRead<VariantRow>(config, "product.product", [["product_tmpl_id", "in", templates.map((t) => t.id)], ["default_code", "!=", false]], ["id", "default_code", "product_tmpl_id"]);
  const withVideo = await fetchTemplateIdsWithVideo(config, templates.map((t) => t.id));
  return { at, names: Object.fromEntries(names), items: toSearchIndexItems(templates, variants, names, withVideo) };
}

const MINUTE = 60_000;

/** "fresh": use it. "old": use it and make a new one behind it. "expired": make a new one first. */
export function searchIndexAge(at: number | undefined, now: number): "fresh" | "old" | "expired" {
  if (at === undefined || now - at >= 30 * MINUTE) return "expired";
  return now - at < 3 * MINUTE ? "fresh" : "old";
}
