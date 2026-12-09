# Faster "Preview as dealer", remembered reads, one search bar and dropdown filters

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Speed-ups, caching, dealer catalogue filters |
| File           | `Documentations MD/portal-speed-and-catalogue-filters.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done (front end only); not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

- **Preview as dealer** (admin) showed a spinner until up to 10 catalogue pages had loaded one after another.
  Page 1 (48 products) now shows as soon as it answers; the other pages are requested together behind it, with a
  "Loading the rest of the catalogue…" note.
- **Remembered reads:** `preview.catalog` is now a cacheable read in `transport.ts` (the in-memory per-visit
  cache that already served every other read). Opening the same preview again shows it at once and refreshes
  quietly. Any change a person makes clears the cache. Private data is still never written to the device.
- **Browser caching:** `vercel.json` now caches `/images/*` for a day (a week stale-while-revalidate). Built
  `/assets/*` were already cached for a year.
- **Dealer "My catalogue":** the second search bar is gone; the top bar is the one search (placeholder
  "Search products or SKU"). On the catalogue page it searches as you type and keeps the chosen company and
  category. Company and Category are dropdowns instead of rows of chips.

## Testing / verification

`PreviewLoad.test.tsx` (page 1 shown while the rest are pending; all pages requested together),
`CatalogFilters.test.tsx` (dropdowns, no page search box, choosing a company changes the address).

## Known issues / follow-ups

Server time per page (Odoo) is unchanged. A larger saving would be one server call for the whole preview.
The public shop's data is not cached beyond the browser's own caching.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Progressive and parallel preview load, preview reads remembered, image cache headers, one search bar and dropdown filters in the dealer catalogue. |
