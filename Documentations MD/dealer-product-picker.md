# Dealer "Add products" picker: images, row ticking, preview

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Product images, click-to-tick rows and product preview in the dealer product picker |
| File           | `Documentations MD/dealer-product-picker.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

In Admin → dealer → catalogue → "Add products", each product now shows its Odoo image. Clicking a
row ticks or unticks it, and clicking the picture or name opens a preview. Search is instant, there is
a company filter, and "Select all" ticks every matching product.

## Why

Owner request (2026-12-08): the list showed names only, only the small checkbox could be clicked,
and there was no way to look at a product before assigning it.

## Scope

Included: the picker list and a preview dialog (images, SKU, brand/category, variants with public
price, description, vehicle fitment); instant search; company filter; select all.

Not included: videos in the preview; images in the assigned-products price grid; any server change.

## Implementation notes

### Speed, company filter, select all (2026-12-08)

Owner report: every search showed a loading placeholder on top of the old results and answers were
slow; no select all; no way to filter by company.

- Cause: each pause in typing called `catalog.searchMaster`, which makes several Odoo requests, and
  the skeleton was drawn above the previous list.
- File: `src/admin/pages/dealers/masterCatalogue.ts` (new) — loads the whole published catalogue once
  from the public `catalog-products` function (60 per page, 2 pages at a time, two retries). The first
  products appear after the first page; the rest follow. Search, company filter, paging and select all
  then run in the browser. Pages are cached by the storefront's own cache (`swrCache`).
- "Company" is the Odoo brand category. If a product has none, a known brand written in brackets in
  its name (e.g. "( Wurth )") is used. The rest are listed as "No company listed".
- "Select all N products" ticks every matching variant on all pages. It is enabled once the whole
  catalogue has loaded. Assigning sends 200 variants per request (the server's limit).
- The dealer's existing products come from `catalog.get` with `live: false` (database only).
- The old checkbox said "not assigned to any dealer yet" but only ever looked at this dealer. It now
  reads "Hide products already added to this dealer" and hides products whose variants are all added.
- File: `src/services/catalog/supabaseCatalogService.ts` — new export `fetchCatalogPage`.
- No server change or deployment. `catalog.searchMaster` stays for the published site.

### Clear button and clearer counts (2026-12-08)

- The search box has a clear (X) button.
- Owner report: ticking "Hide products already added" lowered "found" but not "Select all". The numbers
  were correct (Select all never included products the dealer has) but nothing said so. The line now
  reads e.g. "420 found · 1 already added" with "Select all 419 not yet added", and "(hidden)" when the
  box is ticked. If everything matching is hidden, a note says so with a "Show it" link.
- A number typed on its own no longer matches inside a longer number: "9 inch" had returned a 6.5 inch
  speaker through its model code "GTO609C". Three or more digits still match part of a SKU.
- Odoo refused some requests (HTTP 502) when 3 pages loaded at once. Now 2 at once, with two retries.

### Images, row ticking, preview

- File: `src/admin/pages/dealers/ProductPicker.tsx` (new) — `PickerModal`, moved out of
  `DealerCatalog.tsx`, plus `ProductPreview`.
- A click on a row toggles all its assignable variants; a variant's own line toggles only that
  variant. Assigned and unavailable variants cannot be ticked.
- Escape closes only the preview when it is open.
- Images use the `catalog-media` proxy URL that the catalogue returns.
- Preview details come from the public `catalog-product-detail` function through
  `supabaseCatalogService`, the same data the website product page uses. If it fails, the preview
  still shows the list image and variants.

## Interfaces / data

No API, database or configuration changes.

## Dependencies

None. Works with the currently deployed functions.

## Testing / verification

- `ProductPicker.test.tsx` (5 tests, including the counts, clear button and number search): image shown, row ticking, search, company filter, select all in
  batches, preview without ticking, Escape. All 274 dealer, admin and shared tests, `tsc -b` and the
  build passed.
- 2026-12-08, real catalogue on a temporary page (since removed), dealer's list faked as empty: first
  products after 1.3 s, all 420 after 7 s, a search takes about 30 ms, reloading from cache is
  immediate, 28 companies listed. Assigning was not run against the live server.
- Browser check on a temporary page (since removed) that rendered the picker with real public
  catalogue data: images, row ticking, preview gallery and description worked, no console errors.
- Not verified inside a signed-in admin session.

## Known issues / follow-ups

- 143 of 420 products have no company in Odoo; they need a brand category there to be filterable.
- The first opening needs about 7 s before "Select all" is enabled.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Instant search, company filter, select all; fixed the double loading |
| 2026-12-08 | Claude | Clear button, clearer counts, whole-number search, gentler loading |
| 2026-12-08 | Claude | Select all now reads "Select all N products" (dropped "not yet added"). |
