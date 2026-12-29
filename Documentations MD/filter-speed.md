# Fast filters

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Fast filters on the website, admin panel and dealer portal |
| File           | `Documentations MD/filter-speed.md` |
| Branch         | `jay/features/dealer-admin-latest-updates` |
| Owner          | Claude (for Jay) |
| Status         | Done; merged to main 2026-12-29 |
| Created        | 2026-12-29 |
| Last updated   | 2026-12-29 |

## Summary

The shop and the admin Products page load their product list once and filter it inside the browser.
Other lists keep their old rows on screen while the new ones load, and most get the other choices ready ahead.

## Why

Owner request (2026-12-29): filters took too long after a click; make all filters on the whole website fast and smooth.

Causes found:

- Products page answers were not remembered, and each request also cleared what other pages remembered.
- Those Products page actions ran next to the database, far from Odoo.
- Many lists went blank on each filter.
- Some searches asked the server at every letter.
- The shop asked Odoo for every filter, about 1 s each.

Measured on localhost:

- Products page filter, 700 sample products: 37 to 67 ms, no server call.
- Shop filter: before about 1 s, after 30 to 160 ms, no server call. 12 filter, sort and page choices gave the same products and values as the server; only products with the same price can come in another order.

## Scope

Included: the shop's filters, sorting, search and pages; the admin Products page; the main admin and dealer lists; analytics.
Not included: the shop's fitment filter and lists of chosen product ids (still asked from the server), and the dealer's
full catalogue page (still asked from the server, but its rows now stay on screen).

## How it works

### Admin Products page

1. The first page comes from the server as before. The whole list loads at the same time (`website.allProducts`).
2. When it is there, filter, search and pages happen in the browser. Archived products and variant SKUs are included.
3. Above 5,000 products the answer is `null`, and the server filters page by page as before.
4. After a change (hide, archive and so on) the row changes at once, and the list is read again.

### Other admin and dealer lists

- **Old rows stay**, faded and not clickable, until the new ones arrive.
- **Other choices are fetched ahead**, one at a time, after the page shows (`useWarm`): dealers, dealer orders, product
  requests and history, and support requests. Never the order lists: reading them also re-sends waiting orders to Odoo.
- **Search waits 250 ms** after the last letter (`useDebounced`): orders, payments, reviews, email delivery and the activity log.
- **Activity log**: the Actor search now covers all entries, not only the page on screen, and the CSV export follows it.
- **Product picker** (homepage, deals, blog): moving, adding or removing a product no longer loads all chosen ones again.
- **Dealer catalogue and pricing**: one request per change instead of two sets; pages of large dealers load together.
- **After a save**, the list reloads with the filter that is chosen now (`useLatest`).
- **Older answers are ignored**, so a slow one never replaces a newer one (`useListLoad`).
- **Analytics answers are remembered**: a filter used before shows at once and is refreshed behind.
- Asking about open orders no longer clears what is remembered. Real changes still do.
- The reviews list now runs next to the database.

### Shop

1. `catalog-search` (the search bar's list) now also carries category ids, category names, old price, variant count and a
   video flag. Its stored copy is `product-media/search-index/v2.json`.
2. `listPage.ts` filters, sorts and pages this list in the browser, with the same rules as `catalog-products`.
3. If the list needs more than 1.5 s or fails, and for fitment or chosen ids, `catalog-products` is asked as before.
4. The list is usually a few minutes old at most. See Known issues for the longest case. Checkout still checks the price on the server.

### Tried and undone

Parallel Odoo calls inside `catalog-products` gave no gain for one request (about 1 s). Six requests at once took 3 to 6 s,
because Odoo slows down. So the shop now asks Odoo less, not faster.

## Files

| File | What it does |
|---|---|
| `src/services/catalog/listPage.ts` | Filters, sorts and pages the shop's list |
| `src/services/catalog/supabaseCatalogService.ts` | Uses the list first, the server as fallback |
| `src/pages/Shop.tsx` | Old products stay, faded, while loading |
| `src/admin/pages/products/ProductBrowser.tsx` | Products page, filtered in the browser |
| `src/admin/hooks/useListLoad.ts` | Faded rows and "ignore older answers" for admin lists |
| `src/hooks/useDebounced.ts` | Waits until typing stops |
| `src/dealer/ui.tsx` | `useWarm`, `staleList` |
| `src/dealer/lib/transport.ts` | What is remembered, what clears it, and what runs near Odoo (`website.*` now does) |
| `src/admin/analytics/hooks.ts` | Remembers analytics answers |
| `supabase/functions/_shared/dealer/websiteProducts.ts`, `odooPort.ts` | `website.allProducts` and its Odoo read |
| `supabase/functions/_shared/dealer/supabaseRepo.ts` | Looks up dealer requests 500 products at a time |
| `supabase/functions/_shared/odoo/searchIndex.ts`, `searchIndexTypes.ts` | The bigger list and its shape |
| `supabase/functions/_shared/odoo/categories.ts` | Category ids, moved out of `catalog.ts` so the browser can use them |
| `supabase/functions/_shared/odoo/client.ts` | Odoo calls that start together share one sign-in |
| `supabase/functions/catalog-search/index.ts` | Stored copy is now `v2.json` |

## Interfaces / data

- `admin-dealers` action `website.allProducts` (permission `products.view`) -> `{ rows }`, or `{ rows: null }` above 5,000 products.
- `GET /functions/v1/catalog-search` -> `{ at, names, items }`. New in each item: `c` category ids, `m` old price (only on sale),
  `n` variant count (only above 1), `y` 1 when it has a video. Public data only.
- No database change, new secret or new package.

## Deploying

Needs `catalog-search` and `admin-dealers`. Without them the pages still work, but ask the server for each filter as before.

## Testing / verification

- New or changed tests: `listPage.test.ts`, `ProductBrowser.test.tsx`, `transport.test.ts`, `searchIndex.test.ts`,
  `engine.products.test.ts`, `odooPort.products.test.ts`. These 6 files pass (42 tests, 2026-12-29).
- The Products page was measured with sample data, not the real product list.

## Known issues / follow-ups

- A new, hidden or repriced product can take a few minutes to change in the shop, at most about an hour (30 minutes on the
  server plus 30 in the browser).
- The admin Products page and the other signed-in pages were tested with sample data, not with a real admin sign-in.
- Older than this change: two people opening an order list at the same moment can both re-send a waiting order to Odoo.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-29 | Claude | First version. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
