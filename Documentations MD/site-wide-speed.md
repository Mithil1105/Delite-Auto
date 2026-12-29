# Site-wide speed: quiet page prefetch and early API connection

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Whole-site loading speed (prefetch + preconnect) |
| File           | `Documentations MD/site-wide-speed.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done; merged to main 2026-12-29 |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-29 |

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

## Homepage banner flicker (2026-12-29)

The homepage showed the banner built into the code first and swapped it for the banner published in admin a moment
later. The two pictures differ, so it looked like a flicker. Now (`src/components/Hero.tsx`):

- First visit: a soft sky-coloured area of the same shape until the published banner has loaded.
- Repeat visit: the banner this browser showed last (`home-hero` in localStorage) shows at once. After a new banner is
  published it changes once, when the new picture has fully loaded.
- The built-in picture shows only when nothing is published, the published picture can't load, or the content can't be
  read and nothing is remembered. Its blurred backdrop now uses the WebP copy, not the 1.9 MB PNG.
- `Home.tsx` passes `status` (`loading`, `failed`, `ready`). Admin previews leave it out, so drafts are never remembered.

Tests: `src/components/Hero.test.tsx`.

## Second pass (2026-12-29): photos, dealer portal, admin

**Photos.** Every photo went through the `catalog-media` function (0.35 to 2.4 s each) although a stored copy was
usually ready. `src/lib/photo.ts` works out the storage address and goes straight there. Cards use the 512 px photo,
search and thumbnails 128 px. If a copy is missing, `installPhotoFallback` (both `main.tsx` files) retries through
`catalog-media`, which also stores it. Brand and category pictures (up to 1.8 MB) use a new `cover_small` copy (640 px,
about 16 KB) that `catalog-media` makes once per version. The large PNGs in `public/images` got WebP copies
(20.7 MB to 1.9 MB); the PNGs stay because CMS content may name them.

**Dealer portal.** The account, the dashboard numbers and the featured products are asked together (`me.extra` takes
`part`: `numbers` runs beside the database, `featured` beside Odoo; without `part` it answers as before). The account
last shown is kept for the tab (`portal-me`, tied to the signed-in person, dropped on sign-out, suspension or an ended
sign-in), so a refresh opens at once and is checked behind. The other screens are asked ahead (`src/dealer/lib/pageLoads.ts`),
except orders. A screen opened meanwhile shares the request (`readAhead`). A cart change now forgets only the cart.

**Admin.** The profile is remembered the same way and read once instead of twice; the role is still enforced by the
database. Common admin pages download when idle; shop pages no longer download there.

**Server.** Sign-in check, account and rate limit run together (`alongside`: the handler must await `allowed` before it
does anything but identify the caller). What is read early from an unverified token is used only once the token is
verified for the same id. `dealers.list` made 4 or more questions per dealer; it now makes one for all
(`dealer_list_stats`, migration `20261229170000`, service role only). Dealer names are read in one question.

## Scope

Not changed: server speed. The database is in Tokyo while the Edge Functions run in Mumbai, and Odoo
paces calls, so first visits to data screens are still limited by that (see `order-screen-speed.md`).
Moving the database to Mumbai is the largest remaining gain and needs a separate decision.

## Testing / verification

Type check and production build clean; both HTML files carry the preconnect. `src` tests pass except the 3
old `odooCheckoutHandoff` failures. Not measured on the live site.

Second pass: tests for `photo`, `transport` (asking ahead, cart), the rate limiter, `ShellStart` (opens at once, never
another person's account, suspended dealer stopped) and paging. Home, Shop and Brands looked at on localhost with real
data. The dealer portal and admin panel were not tried signed in.

## Third pass (2026-12-29): uploaded pictures

The homepage banner was a 1.8 MB PNG. `mediaPublicUrl` (`publishedCmsService.ts`) shows a small copy from
`public/images/uploads` for the 8 heaviest old uploads; the originals stay in storage. `shrinkPhoto` makes every new
admin or review upload at most 1920 px, as WebP. The footer jump on loading pages is in `mobile-layout.md`.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Added idle page prefetch for the storefront and dealer portal, and Supabase preconnect. |
| 2026-12-12 | Claude | Status corrected: the work is committed. Added the missing row in index.md. |
| 2026-12-22 | Claude | Merged to `main` with the rest of Jay's branches (loader, dealer portal, speed and caching); status updated. |
| 2026-12-29 | Claude | Second pass: photos straight from storage, light pictures, dealer portal and admin open at once, fewer server questions. `dealer-portal`, `admin-dealers`, `catalog-media` deployed; pages local only. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
| 2026-12-29 | Claude | Third pass: homepage banner 1.8 MB to 129 KB, uploads made smaller, no footer jump, shorter fade-in. Local only. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
| 2026-12-29 | Claude | Homepage banner no longer flickers: the old built-in picture is not shown before the published one. Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
