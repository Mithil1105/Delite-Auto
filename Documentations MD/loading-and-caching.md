# Loading animations and browser caching

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Loading animations and browser caching   |
| File           | `Documentations MD/loading-and-caching.md` |
| Branch         | main (not committed)                     |
| Owner          | Claude                                   |
| Status         | Done (local only)                        |
| Created        | 2026-12-08                               |
| Last updated   | 2026-12-29                               |

## Summary

Every network request and page download now shows an animated indicator, repeat visits are served
from a browser cache, and the storefront downloads each page's code only when it is needed.

## Why

The user reported the site feels slow and shows nothing while it loads. Several guards rendered a
blank screen, many screens showed plain "Loading…" text, and nothing was cached across visits.

## Scope

Included: storefront, admin and dealer portal loading states; public catalogue/CMS cache; in-memory
cache for dealer and admin-dealers reads; code splitting; long-term caching of built assets.
Not included: server-side speed (Edge Function and Odoo response times are unchanged, so a first
visit still waits on them).

## Implementation notes

- `src/lib/progress.ts` — counts in-flight `fetch` calls (analytics excluded) and `lazyPage` downloads.
- `src/components/ui/Loader.tsx` — `TopProgressBar`, `Loader`, `PageLoader`.
- `index.html`, `dealer.html` — branded loading screen shown before any JavaScript has loaded.
- `SplashLoader` — the same screen while the dealer portal or admin opens (sign-in check, account
  load); offers Reload after 8 s. The
  dealer shell keeps its header and menu while a page's code downloads.
- One animation everywhere: the "D" in a spinning ring (`LoaderMark` in `Loader.tsx`), the same one
  as the opening screen. `Loader`, `PageLoader` and `PageLoading` (`src/dealer/ui.tsx`) all use it,
  so use one of these for any page, tab, dialog or panel. No grey placeholder boxes, and only one
  indicator per loading area. Buttons use `Spinner`, the same ring without the letter.
- **Always the same red.** Every loader (the ring, the in-page loader, the thin top bar, the dealer portal's
  route bar) uses `--loader-color` (`#e11d26`, defined in `src/index.css`). They must never read
  `--dealer-accent`: that is a dealer's brand colour, set to indigo `#10148F` on the admin dealer pages and
  in the dealer portal, which made the same loader purple there and red elsewhere (2026-12-09). Buttons'
  `Spinner` follows the button's text colour on purpose.
- **The opening screen is the ring alone**, like the screen shown before JavaScript loads. It has no sliding
  bar, and the thin top bar is hidden while it shows (`body.has-splash`), so there is never a second line.
- `src/lib/swrCache.ts` — stale-while-revalidate cache in memory and `localStorage`, public data only.

| Data | Used as is | Shown while refreshing, up to |
|---|---|---|
| Whole product list (`catalog-search`: search bar, and the shop's filters since 2026-12-29) | 2 min | 30 min |
| Product lists from the server (`catalog-products`: fitment, chosen ids, or when the whole list is slow) | 2 min | 30 min |
| Product detail | 30 s | 10 min |
| Categories | 10 min | 24 h |
| Published CMS content, promotions | 30 s | 1 h |

- Inside `/admin`, published CMS content is always read live and the stored copy is dropped.
- `src/dealer/lib/transport.ts` + `src/dealer/ui.tsx` — read results are kept in memory and `sessionStorage`. Any
  action that changes something, or a different signed-in user, empties them. Asking about open orders does not (2026-12-29). `useApi` shows the kept result at once
  and refreshes it.
- **Changing a filter (2026-12-29):** the old rows stay on screen, faded and not clickable, instead of a loader. The loader
  shows only when there are no rows yet. `staleList` and `useWarm` (`src/dealer/ui.tsx`), `useListLoad`
  (`src/admin/hooks/`). Analytics answers are remembered too. See [filter-speed.md](filter-speed.md).
- `src/App.tsx` — all storefront pages except Home are lazy; Shop, product and Cart are preloaded
  after 2.5 s.
- `vite.config.ts` — React and Supabase in their own files. `vercel.json` — `/assets/*` is
  `immutable` on the main host.

## Interfaces / data

`cached()`, `clearCached()`, `lazyPage()`, `captureReads()`, `readCache`. `localStorage` keys start
with `delite:cache:v1:`.

## Dependencies

No new packages.

## Testing / verification

- `npx tsc -b` and `npx vite build` pass. `npx vitest run`: only the 3 known failures in
  `src/lib/odooCheckoutHandoff.test.ts` on the final run.
- Preview: shop shows the progress bar and skeleton, then products; after a reload products appear
  with no catalogue request. Admin and dealer sign-in pages render.
- Initial storefront JavaScript went from about 272 KB to 230 KB gzipped.
- 2026-12-09: `src/components/ui/Loader.test.tsx` (4 tests) guards the colour (no loader rule may use
  `--dealer-accent`, the HTML opening screens use the same red) and the splash (no bar, top bar hidden). Checked
  in a real browser: a loader inside an indigo dealer area computes to `rgb(225, 29, 38)`.
- Not exercised: signed-in admin and dealer screens (needs the user's sign-in).

## Known issues / follow-ups

- A visitor can see a price or stock level up to the ages above after it changes in Odoo. In the shop it can be about an
  hour, because the server's copy of the list can also be 30 minutes old. Checkout
  is priced and checked by the server.
- After publishing in the admin, other visitors may see the old content once before the new one.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Proper opening screen and shimmer skeletons for admin and dealer portal |
| 2026-12-08 | Claude | Removed the double loading indicator (spinner plus grey boxes): spinner only. 276 tests and type check pass; signed-in screens not viewed. |
| 2026-12-08 | Claude | The brand "D" animation replaces every spinner and placeholder in storefront, admin and dealer portal. 276 tests, type check and build pass; signed-in screens not viewed. |
| 2026-12-09 | Claude | Loaders no longer take the dealer accent colour: one red (`--loader-color`) everywhere; the opening screen lost its sliding bar and hides the top bar; the dealer route bar is red. Test added. |
| 2026-12-10 | Claude | The ring/bar animations were replaced by the written Delite logo; see delite-writing-loader.md. |
| 2026-12-10 | Claude | Top progress bar and dealer route bar removed; one delayed loader at a time (delite-writing-loader.md). |
| 2026-12-29 | Claude | Filters keep the old rows, faded; the shop filters the whole product list in the browser. See filter-speed.md. Not pushed. |
