# Site-wide speed: quiet page prefetch and early API connection

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Whole-site loading speed (prefetch + preconnect) |
| File           | `Documentations MD/site-wide-speed.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done (front end only); not seen on the live site; merged to main 2026-12-22 |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-22 |

## Summary

Request: make the whole website fast, with no screen pausing to load. Most caching already existed
(`loading-and-caching.md`: asset headers, public catalogue/CMS cache, dealer/admin read caches, route
code-splitting, `storefront-performance-2026-10.md`). This pass adds the two remaining front-end gaps:

1. **Quiet prefetch of page code** (`prefetchIdle` in `src/lib/progress.ts`). Once the first screen is
   up and the browser is idle, the storefront downloads its other public pages (Shop, Product, Cart,
   Deals, Brands, Car models, Contact, About, Blog, FAQ) and the dealer portal downloads all of its
   screens, one at a time. A later click no longer waits for a download. Skipped for /admin and /dealer
   visitors on the storefront, on Data Saver and on 2G. No progress bar is shown for it.
2. **Early connection to the API** (`<link rel="preconnect">` to the Supabase host in `index.html` and
   `dealer.html`), saving the connection set-up time on the first data request.

## Scope

Not changed: server speed. The database is in Tokyo while the Edge Functions run in Mumbai, and Odoo
paces calls, so first visits to data screens are still limited by that (see `order-screen-speed.md`).
Moving the database to Mumbai is the largest remaining gain and needs a separate decision.

## Testing / verification

Type check and production build clean; both HTML files carry the preconnect. `src` tests pass except the 3
old `odooCheckoutHandoff` failures. Not measured on the live site.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Added idle page prefetch for the storefront and dealer portal, and Supabase preconnect. |
| 2026-12-12 | Claude | Status corrected: the work is committed. Added the missing row in index.md. |
| 2026-12-22 | Claude | Merged to `main` with the rest of Jay's branches (loader, dealer portal, speed and caching); status updated. |
