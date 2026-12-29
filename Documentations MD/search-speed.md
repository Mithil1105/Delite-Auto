# Fast search

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Fast search in the browser (website and dealer portal) |
| File           | `Documentations MD/search-speed.md` |
| Branch         | `jay/features/dealer-admin-latest-updates` |
| Owner          | Claude (for Jay) |
| Status         | Done; merged to main 2026-12-29 |
| Created        | 2026-12-26 |
| Last updated   | 2026-12-29 |

## Summary

The search bar loads one short list of all products and searches it inside the browser.
Typing no longer waits for the server or Odoo.

## Why

Owner request (2026-12-26): the search bar stayed on "Searching" and must be much faster.
The cause: every new word was a new Odoo search, made of several Odoo calls one after another.

| Measured on localhost with the live catalogue | Before | After |
|---|---|---|
| Suggestions for a new word | 0.6 to 3.4 s, plus a 0.25 s wait | about 0.01 s |
| Getting the product list (once, in the background) | - | 0.13 to 0.43 s; 3.5 s when Odoo must be read |
| Enter right after typing | about 2.3 s | about 2.3 s |
| Enter after a pause of a few seconds | about 2.3 s | about 0.13 s |

These are the numbers of 2026-12-26. Since 2026-12-29 the results page also uses the list, see [filter-speed.md](filter-speed.md).

## Scope

Included: suggestions on the website (desktop, phone) and in the dealer portal, including the admin's
"Preview as dealer"; loading the website's results page ahead of Enter; better order; smaller photos.
Not included: the dealer's full catalogue page and the admin product searches still ask the server, except the admin
Products page (since 2026-12-29, see [filter-speed.md](filter-speed.md)).
No typo tolerance.

## How it works

1. **The list.** `catalog-search` returns every published product with id, name, link, SKUs, brand or
   category, price and photo version. Since 2026-12-29 also category ids and names, old price, variant count and a video flag,
   for the shop's filters. 585 products were 42 KB compressed before these were added.
2. **Server copy.** The list is kept in Storage (`product-media/search-index/v2.json`), so visitors rarely
   cause an Odoo call. Under 3 minutes old: used. 3 to 30 minutes: used, and renewed behind the answer.
   Older: made again first.
3. **Browser copy.** The website loads it 1.5 s after the page opens, or when the box is opened. It is used for
   2 minutes, then renewed in the background; never used after 30 minutes.
4. **Searching.** Each letter filters the list with the same rule as the server (`_shared/search.ts`), so the
   results and "See all N" agree with the results page.
5. **Order.** Names that start with the typed text, then words that start with it, then the rest.
6. **Enter.** After a 0.5 s pause in typing, the first results page is prepared ahead. It comes from the list; the server is asked
   only when the list needs more than 1.5 s.
7. **If the list is missing**, the box searches on the server as before.

### Dealer portal

`catalog.index` returns the signed-in dealer's own visible products at its own prices. It uses the same code as
the catalogue (`buildCatalog`). The list is private: memory and sessionStorage only, wiped at sign-out, and
loaded again when Delite changes the dealer's products or prices.

## Files

| File | What it does |
|---|---|
| `supabase/functions/catalog-search/index.ts` | New public endpoint and its Storage copy |
| `supabase/functions/_shared/odoo/searchIndex.ts` | Builds the list from Odoo; decides when a copy is too old |
| `supabase/functions/_shared/odoo/searchIndexTypes.ts` | The shape of the list, shared with the browser |
| `supabase/functions/_shared/dealer/engine.ts` | `catalog.index`, also allowed in `preview.read` |
| `src/lib/productSearch.ts` | Search and order in the browser; small photo address |
| `src/services/catalog/supabaseCatalogService.ts` | `getSearchProducts` |
| `src/services/catalog/types.ts` | `SearchProduct`, `SHOP_PAGE_SIZE` |
| `src/dealer/lib/searchIndex.ts` | The dealer's private list |
| `src/dealer/lib/dealerApi.ts`, `transport.ts` | `searchIndex`; `catalog.index` as a read that uses Odoo |
| `src/components/ui/SearchSuggest.tsx` | `instant` (answer without a request) and `onOpen` |
| `src/components/Header.tsx`, `src/dealer/DealerShell.tsx` | Connect the box to the lists |

## Interfaces / data

- `GET /functions/v1/catalog-search` -> `{ at, names, items: [{ id, slug, name, skus, detail, price, v, c, m?, n?, y? }] }`. Public data only.
  The new fields are explained in [filter-speed.md](filter-speed.md).
- `dealer-portal` action `catalog.index` -> `{ items: [{ templateId, name, skus, imageUrl, category, fromPricePaise, taxBasis, variantCount }] }`.
- No database change, new secret or new package.

## Deploying

`npx supabase functions deploy catalog-search` (also `dealer-portal`, `admin-dealers`), always with
`--project-ref zafjmlwbolgdattfdgch --use-api`. All three were deployed on 2026-12-26.
The bigger list of 2026-12-29 needs `catalog-search` again.
The website change must reach `main` before visitors get it.

## Testing / verification

- New tests: `productSearch.test.ts`, `searchIndex.test.ts`, `ShellSearch.test.tsx`; more in
  `SearchSuggest.test.tsx`, `engine.e2e.test.ts` (own products and prices only) and `engine.idor.test.ts`.
- Live catalogue: for 8 searches the browser and the server found the same number of products, and every
  product of the server's first page was in the browser's result.
- Checked on localhost at desktop and phone width.
- Not checked: signed in as a real dealer.

## Known issues / follow-ups

- A new, hidden or repriced product can take a few minutes to change in the suggestions and the shop, at most about an hour
  (30 minutes on the server plus 30 in the browser). The product page and checkout always use live data.
- Above about 1,500 products (a little fewer since the list grew on 2026-12-29) the browser keeps the list only until the page is reloaded (300,000 character limit in `swrCache.ts`).

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-26 | Claude | First version. |
| 2026-12-29 | Claude | The list carries more fields and also serves the shop's filters; stored copy is `v2.json`. Not pushed. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
