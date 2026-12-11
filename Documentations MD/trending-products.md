# Trending products: hand-picked or Odoo best sellers

> Follows `template.md`.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Trending products with an automatic best-seller switch |
| File           | `Documentations MD/trending-products.md` |
| Branch         | `preet/features/3d`                     |
| Owner          | —                                       |
| Status         | In Progress (`catalog-bestsellers` deployed 2026-12-11; switch not yet turned on; website pushed to `preet/features/3d`, not deployed) |
| Created        | 2026-12-11                              |
| Last updated   | 2026-12-11                              |

## Summary

Admin → Product lists → Trending has a switch. Off: the website shows the hand-picked list. On: it shows the
products that sell the most in Odoo and follows sales by itself. The landing page section is now headed
"Trending products" and is the same for every visitor.

## Why

Requested by the user. The landing section had turned into "Trending for your <vehicle>", which was not wanted;
it should show the trending products set in admin, and there was no way to have Odoo's sales choose them.

## Scope

Included: the admin switch and preview, the new `catalog-bestsellers` function, the landing "Trending products"
section, the `/store` home Trending rail and the admin homepage preview (same rule for all three).

Not included: no database migration (`mode` is a new key in the existing section JSON), no change to Odoo or to
existing edge functions. Vehicle-specific results stay in the finder and shop (`vehicle-finder.md`).

## Implementation notes

- File: `src/admin/pages/merchandising/Trending.tsx` — switch, live preview of the best sellers, picker relabelled
  "Backup list" when automatic. Publish now saves unsaved changes first (it used to publish the older draft).
- File: `src/lib/trending/trending.ts`, `src/hooks/useTrendingIds.ts` — the one rule: manual → picked list;
  automatic → best sellers, or the picked list if there are none or the function fails.
- File: `supabase/functions/catalog-bestsellers/index.ts` — new. Ids only, no quantities or money. 15-minute cache.
- File: `supabase/functions/_shared/odoo/bestsellers.ts` — units sold from `sale.report` (includes point of sale
  where Odoo has it), confirmed sales only, website products only, last 90 days; a year if fewer than 8 sold. Top 16.
- File: `src/landing/sections/Shop.jsx` — vehicle heading and text removed; keeps the admin's order / sales rank.
- File: `src/data/landingContent.ts` — the Landing page editor's heading field is now `heading` (default
  "Trending products"), so the old saved "Trending accessories." is ignored. Its second product list for this
  section was removed: Product lists → Trending is the only place.
- File: `src/pages/Home.tsx`, `src/admin/components/HomeSectionPreview.tsx` — use the same rule.

If both lists are empty, the landing page shows Odoo category 18 (as before). On 2026-12-11 that category is
"Treding bikr acc", so it shows bike products only.

## Interfaces / data

- `GET /functions/v1/catalog-bestsellers` → `{ ids: number[], days: 90 | 365 }`.
- CMS `merchandising` page, `trending` section: `{ productIds: number[], mode?: "manual" | "auto" }`.
  No `mode` means manual.

## Dependencies

Existing `ODOO_*` secrets. The Odoo API user needs read access to Sales (`sale.report`).

## Testing / verification

- `npx tsc -b`, `npm run build`, `npx vitest run` pass. New: `bestsellers.test.ts`, `trending.test.ts`.
- Headless browser with sign-in, CMS and the new function **simulated** (no live data written): switch on/off,
  preview, Publish saving first, state after reload, missing-function warning; landing page order in automatic
  mode, manual mode, and fallback when the function is missing.
- Deployed 2026-12-11. Against real Odoo it returned 16 products, `days: 365` (so fewer than 8 website products
  sold in the last 90 days). The admin preview and the landing page showed that ranking in order.
- Not checked: the ranking against Odoo's own sales report (no direct Odoo access here).

## Known issues / follow-ups

- The ranking is whatever sells in Odoo, including workshop supplies listed on the website (on 2026-12-11 a glass
  cleaner and a bit adapter are in the top 16). Use the hand-picked list to avoid that.
- The website needs this branch deployed too before the switch has any effect there.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-11 | Claude | Initial version. |
| 2026-12-11 | Claude | Deployed `catalog-bestsellers`; verified it returns real best sellers. |
| 2026-12-11 | Claude | Committed and pushed to `preet/features/3d`. Website not deployed. |
