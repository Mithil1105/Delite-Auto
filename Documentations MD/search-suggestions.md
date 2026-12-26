# Search suggestions while typing

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Product dropdown under the search bar (website and dealer portal) |
| File           | `Documentations MD/search-suggestions.md` |
| Branch         | `jay/features/dealer-admin-latest-updates` |
| Owner          | Claude (for Jay) |
| Status         | Done; merged to main 2026-12-26 |
| Created        | 2026-12-26 |
| Last updated   | 2026-12-26 |

## Summary

Typing in the search bar lists matching products under it, with photo, name and price. A click opens the product.

## Why

Owner request (2026-12-26): search needed Enter before anything showed; it should work like other shops.

## Scope

Included: website header (desktop and phone) and the dealer portal's top bar, which now also shows on phones.
Not included: typo tolerance, recent searches.

## Implementation notes

- `src/components/ui/SearchSuggest.tsx` — shared box. Starts at the first letter and answers at once from a list in the browser
  (see [search-speed.md](search-speed.md)); without that list it waits 250 ms and asks the server. It shows 6 products and "See all". Arrow keys and Enter pick; Escape closes; plain Enter opens all results.
  A late answer to an older word is ignored.
- `src/components/Header.tsx` — uses `getSearchProducts`, or `getProductsPage` as fallback. A pick records `search_result_click`.
- `src/dealer/DealerShell.tsx` — uses `dealerApi.searchIndex`, or `dealerApi.catalog` as fallback, so only this dealer's products and prices show.
- Texts in English, Hindi and Gujarati: `header.search*`.

## Interfaces / data

See [search-speed.md](search-speed.md).

## Dependencies

[server-side-search.md](server-side-search.md).

## Testing / verification

- `SearchSuggest.test.tsx` (5 tests).
- Website on localhost with the live catalogue: "mat", "4", "seat" and a nonsense word.
- Dealer portal with sample data, desktop and phone. Not checked signed in as a real dealer.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-26 | Claude | First version. |
| 2026-12-26 | Claude | Suggestions now come from a list in the browser. This part is local, not on the pushed branch. |
