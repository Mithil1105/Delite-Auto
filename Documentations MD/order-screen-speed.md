# Faster order screens and fewer waits

## Metadata

| Field          | Value                                     |
|----------------|-------------------------------------------|
| Feature name   | Order screen and request speed            |
| File           | `Documentations MD/order-screen-speed.md` |
| Branch         | main (not pushed)                         |
| Owner          | Jay                                       |
| Status         | Done (server live, website not published) |
| Created        | 2026-12-08                                |
| Last updated   | 2026-12-08                                |

## Summary

An order now opens from the database first, then fills in what comes from Odoo.

## Why

The user reported the order popup taking very long. Causes found:

1. The database is in Tokyo and Odoo is quick only from Mumbai. `orders.get` ran in Mumbai, so each of
   its database queries crossed to Tokyo, and it made about 10 Odoo calls, mostly one after another.
2. Odoo spaces out back-to-back calls (measured: about 200 ms each after the first few).
3. The browser repeated its CORS permission check before almost every request.

## Scope

Admin order popup, dealer order page, request headers, product display data on the dealer server.
Not done: moving the database to Mumbai (the largest remaining gain; needs a planned migration).

## Implementation notes

- `engine.ts` `orderDetail()`: `orders.get` with `live: false` answers from the database only; the
  normal call runs the status/shipment half and the photo half side by side.
- `src/dealer/lib/useOrderDetail.ts`: asks for both, shows the quick answer, then the full one.
  `transport.ts` runs the quick one in Tokyo.
- `DealerTabs.tsx`: the popup shows number, status, dealer, date and total from the list immediately.
- `Access-Control-Max-Age: 7200` on `dealer-portal`, `admin-dealers`, `catalog-products`,
  `catalog-product-detail`.
- `odooPort.ts`: `searchProducts` and `templateCategories` results are reused for 60 s per warm
  server instance. `getVariantInfo` (cart and order checks) is never cached.
- `_shared/odoo/client.ts` retries on HTTP 429; the fixed 150 ms pauses in product loading are gone.
  Timings did not change from removing them, because Odoo paces the calls itself.

## Interfaces / data

`orders.get` payload: new optional `live` (default true). Older clients are unaffected.

## Dependencies

N/A.

## Testing / verification

- `tsc -b` clean; 373 tests pass, 3 old checkout tests fail as before.
- Popup checked with sample data and a slow live answer: header at once, lines on the quick answer,
  replaced by the full answer.
- Live: Odoo calls timed through a temporary probe on `catalog-products` (removed afterwards);
  new header confirmed on all four functions.
- Not measured: the real `orders.get` time, which needs a signed-in admin.

## Known issues / follow-ups

- Until the website is published, the live site still uses the one-step order load.
- Product lists on the storefront still take about 0.9 s: five paced Odoo calls.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
