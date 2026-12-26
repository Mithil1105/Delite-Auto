# Search suggestions while typing

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Product dropdown under the search bar (website and dealer portal) |
| File           | `Documentations MD/search-suggestions.md` |
| Branch         | `jay/features/search-suggestions-and-dealer-payment-lock` |
| Owner          | Claude (for Jay) |
| Status         | Done; not in main yet |
| Created        | 2026-12-26 |
| Last updated   | 2026-12-26 |

## Summary

Typing in the search bar lists matching products under it, with photo, name and price. A click opens the product.

## Why

Owner request (2026-12-26): search needed Enter before anything showed; it should work like other shops.

## Scope

Included: website header (desktop and phone) and the dealer portal's top bar, which now also shows on phones.
Not included: typo tolerance, relevance ranking, recent searches.

## Implementation notes

- `src/components/ui/SearchSuggest.tsx` — shared box. Starts at the first letter, waits 250 ms after typing,
  shows 6 products and "See all". Arrow keys and Enter pick; Escape closes; plain Enter opens all results.
  A late answer to an older word is ignored.
- `src/components/Header.tsx` — uses `catalogService.getProductsPage`. A pick records `search_result_click`.
- `src/dealer/DealerShell.tsx` — uses `dealerApi.catalog`, so only this dealer's products and prices show.
- Texts in English, Hindi and Gujarati: `header.search*`.

## Interfaces / data

No server change.

## Dependencies

[server-side-search.md](server-side-search.md).

## Testing / verification

- `SearchSuggest.test.tsx` (4 tests).
- Website on localhost with the live catalogue: "mat", "4", "seat" and a nonsense word.
- Dealer portal with sample data, desktop and phone. Not checked signed in as a real dealer.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-26 | Claude | First version. |
