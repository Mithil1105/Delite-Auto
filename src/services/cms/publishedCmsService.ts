import { supabase } from "../../lib/supabaseClient";
import type { ImagePositionByDevice } from "../../lib/media/imagePosition";
import { cached, clearCached } from "../../lib/swrCache";

/**
 * The ONE file public storefront components read CMS content through — mirrors
 * src/admin/services/cmsService.ts's shape but queries cms_section_published (never drafts), with
 * no admin-only assumptions. Deliberately lives outside src/admin/ (unlike the admin-only
 * cmsService.ts) since Home.tsx/Header.tsx/Footer.tsx and their hooks import it — same boundary
 * reasoning as src/services/catalog/catalogService.ts. Public RLS
 * (20260918084540_add_public_cms_read_policies.sql) governs this at the database level too — this
 * file can't leak a draft even if misused, since drafts simply aren't in the table it queries.
 * See Documentations MD/delite-admin.md, "Published CMS store service".
 */

export interface PublishedSection {
  sectionKey: string;
  sectionType: string;
  content: Record<string, unknown>;
  visible: boolean;
  displayOrder: number;
}

/** One query per page — every section's published content in a single round trip (spec: avoid
 * N+1 across 11+ CMS sections). */
export function getPublishedPageSections(pageSlug: string): Promise<PublishedSection[]> {
  return cachedCms(`cms:page:${pageSlug}`, () => fetchPageSections(pageSlug));
}

/** Published content is kept in the browser for repeat visits. Inside /admin it is always read live
 * and the stored copy is dropped, so an editor never sees their own publish as stale. */
function cachedCms<T>(key: string, load: () => Promise<T[]>): Promise<T[]> {
  if (typeof location !== "undefined" && location.pathname.startsWith("/admin")) {
    clearCached("cms:");
    return load().catch(() => []);
  }
  return cached(key, load, { freshMs: 30_000, maxAgeMs: 60 * 60_000 }).catch(() => []);
}

async function fetchPageSections(pageSlug: string): Promise<PublishedSection[]> {
  if (!supabase) return [];
  const { data: page, error: pageError } = await supabase.from("cms_pages").select("id").eq("slug", pageSlug).maybeSingle();
  if (pageError) throw pageError;
  if (!page) return [];

  const { data, error } = await supabase
    .from("cms_sections")
    .select("section_key, section_type, cms_section_published(content, visible, display_order)")
    .eq("page_id", page.id);
  if (error || !data) throw error ?? new Error("No data");

  return data
    .map((row): PublishedSection | null => {
      const pub = Array.isArray(row.cms_section_published) ? row.cms_section_published[0] : row.cms_section_published;
      if (!pub) return null;
      return {
        sectionKey: row.section_key,
        sectionType: row.section_type,
        content: (pub.content as Record<string, unknown>) ?? {},
        visible: pub.visible,
        displayOrder: pub.display_order,
      };
    })
    .filter((r): r is PublishedSection => r !== null)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export interface PublishedPromotion {
  id: string;
  heading: string;
  subheading: string | null;
  body: string | null;
  imageStoragePath: string | null;
  mobileImageStoragePath: string | null;
  imagePosition: ImagePositionByDevice | null;
  mobileImagePosition: ImagePositionByDevice | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  displayOrder: number;
}

export function getPublishedPromotions(): Promise<PublishedPromotion[]> {
  return cachedCms("cms:promotions", fetchPromotions);
}

async function fetchPromotions(): Promise<PublishedPromotion[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("cms_promotions")
    .select("id, heading, subheading, body, image_storage_path, mobile_image_storage_path, image_position, mobile_image_position, cta_label, cta_url, display_order")
    .eq("status", "published")
    .eq("enabled", true)
    .order("display_order", { ascending: true });
  if (error || !data) throw error ?? new Error("No data");
  return data.map((r) => ({
    id: r.id,
    heading: r.heading,
    subheading: r.subheading,
    body: r.body,
    imageStoragePath: r.image_storage_path,
    mobileImageStoragePath: r.mobile_image_storage_path,
    imagePosition: (r.image_position as ImagePositionByDevice | null) ?? null,
    mobileImagePosition: (r.mobile_image_position as ImagePositionByDevice | null) ?? null,
    ctaLabel: r.cta_label,
    ctaUrl: r.cta_url,
    displayOrder: r.display_order,
  }));
}

/**
 * Pictures uploaded before uploads were made smaller (300 KB to 1.9 MB each), by the number their name starts with.
 * The website shows the small copy in public/images/uploads; the uploaded original stays as it is.
 */
const SMALL_COPIES = new Set(["1791721013720", "1791721176847", "1791721519974", "1791721915088", "1791722151438", "1797970858152", "1796620863897", "1798198809816"]);

/** Builds a public URL for a marketing-media Storage object from its stored path. */
export function mediaPublicUrl(storagePath: string): string {
  const upload = /\/(\d{13})-[^/]+$/.exec(storagePath)?.[1];
  if (upload && SMALL_COPIES.has(upload)) return `/images/uploads/${upload}.webp`;
  const base = import.meta.env.VITE_SUPABASE_URL ?? "";
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/marketing-media/${storagePath}`;
}
