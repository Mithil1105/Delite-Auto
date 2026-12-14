# Search in the top bar of the 3D landing and explorer

> Follows `template.md`.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Search icon left of Cart in the landing and explorer top bar |
| File           | `Documentations MD/landing-nav-search.md` |
| Branch         | `preet/features/3d`                      |
| Owner          | —                                        |
| Status         | Done (verified locally; not deployed) |
| Created        | 2026-12-12                              |
| Last updated   | 2026-12-14                              |

## Summary

The top bar of the 3D landing page (`/`) and of the 3D explorer (`/product`) now has a magnifier icon to the left of
the Cart button on phones, tablets and desktops. It opens a search field under the bar and searches the shop the same
way the store header does: the words go to `/shop?q=<words>`, an empty search opens `/shop`.

Since 2026-12-14 the Cart link in these two bars is an icon only (the word "Cart" is gone on every screen size), styled
like the search and menu icons next to it.

## Why

The user asked for a search icon on the left of Cart "on mobile and pc and tablets" that can be used "as same as on
product page". Until now the only search box was in the store header (`src/components/Header.tsx`), which the landing
and the explorer do not use (they have their own black/light bar in `Chrome.jsx` / `ProductPage.jsx`).

## Scope

Included:
- A shared `NavSearch` component, added to both top bars right before the Cart button.
- Styling for the dark bar (landing) and the light bar (explorer), phone to desktop.
- The bar stays on screen while the search field is open.

Not included:
- No change to the store header or the shop page. The shop page already reads `?q=` and records the search itself.
- No suggestions / live results while typing (the store header does not have them either).
- No analytics call from the landing: it has no analytics code, and the shop page logs the search when its results load.

## Implementation notes

- File: `src/landing/components/NavSearch.jsx` (new) — the button (`button.nav__icon`, `aria-label="Search"`,
  `aria-expanded`, `aria-controls`) and the field row. Open: the field is focused; Escape closes and puts focus back on
  the icon; a press outside closes; the icon toggles (it shows an X while open). Submit: `preventDefault`, trim, then
  `window.location.assign('/shop?q=' + encodeURIComponent(term))`, or `/shop` when empty. A plain full page load is used
  because the landing and the explorer live outside the store's React router. The form also has
  `action="/shop" method="get"`, so it still works if the script is not running.
- File: `src/landing/Chrome.jsx` — `<NavSearch />` before the cart link in `Nav`; the scroll handler no longer slides the
  bar away (`is-hidden`) while the nav has the `has-search` class (set by `NavSearch` while its field is open).
- File: `src/landing/product/ProductPage.jsx` — `<NavSearch />` before the cart link in the explorer's header.
- File: `src/landing/navpages.css` — replaced the old, unused `.nav__searchrow` rules. The row is `position:absolute`
  against the fixed `.nav` (`left:0; right:0; top:100%`), so it sits right under the bar at every width and is as wide
  as the bar's content. Dark bar: `--dark` background; light bar (`.nav[data-theme='light']`): white with ink text.
  Field: pill shape, 46px (44px on phones) high, 16px text so iOS does not zoom the page; Search button in the logo blue
  (`--btn`). Focus ring is light on the dark bar and logo blue on the light bar. Slight fade-in, off under
  `prefers-reduced-motion`.
- The existing pages menu (`PagesMenu.jsx`) closes on a press outside, and the search closes on a press outside, so the
  two never stay open together (clicking one icon closes the other).

- Cart link, icon only (2026-12-14), in `Chrome.jsx` and `ProductPage.jsx`: `a.nav__icon` (42x42, 20px cart icon), the
  same box and hover as the search and menu icons. The item count is `b.nav__badge` on the icon's top right corner, only
  when the cart is not empty. `aria-label` still reads "Cart, N items" for screen readers. The old `.cartbtn` rules in
  `styles.css` and `navpages.css` were removed. The store header (`src/components/Header.tsx`) and the dealer portal
  already showed an icon only. Checked on `/` and `/product` at 320x568, 390x844, 844x390, 820x1180, 1024x768 and
  1440x900, with 0 and 3 items: no text, no horizontal overflow.

## Interfaces / data

- URL contract (unchanged, owned by `src/pages/Shop.tsx`): `/shop?q=<encoded words>`.
- `NavSearch` takes no props. CSS hooks: `.nav__search`, `.nav__searchrow`, class `has-search` on `.nav`.

## Dependencies

None. Uses the existing tokens in `src/landing/styles.css` (`--dark`, `--dark-2`, `--light`, `--white`, `--ink`, `--btn`,
`--line-d`, `--line-l`, `--mute-d`, `--mute-l`, `--gutter`, `--maxw`).

## Testing / verification

Playwright (playwright-core, headless Chromium, dev server on port 5173), scripts kept in the session scratchpad:
- 390×844, 320×640, 768×1024, 1440×900 on `/`: icon sits left of Cart (e.g. at 390: search 230–272, cart 274–326, menu
  328–370, no horizontal overflow, also at 320); open → field focused; Escape closes and focuses the icon; press
  outside closes; clicking the icon twice closes; typing `  floor mats & seat  ` + Enter requests
  `/shop?q=floor%20mats%20%26%20seat`; empty + Search button requests `/shop`.
- `/product` (light bar) at 1440×900 and 390×844, and `/` at 390: opening the pages menu then the search icon leaves only
  the search open and vice versa; Enter requests `/shop?q=seat%20cover`.
- Scrolling down with the field open (390×844 in the shop area): the bar did not slide away.
- `/shop?q=seat%20cover` in the dev server: "30 products · Showing results for "seat cover"" with matching products.
- Nav spacing with the extra icon at 1201, 1280, 1366 (all links shown, at least 54px free each side of the links) and
  1180, 1024, 900, 844 (links hidden): no overflow, bar height still 72px.
- Screenshots reviewed on the dark bar (hero and the light shop area) and on the light bar (explorer).
- `npm run build` passes; `npx vitest run`: 38 files, 399 tests passed, 1 skipped; `oxlint src/landing` shows only the
  warnings that were there before (none in `NavSearch.jsx`).
- Not run: Playwright visual baselines (`npm run test:visual`), real-device touch testing.

## Known issues / follow-ups

- The store header's own search box is not pre-filled on `/shop?q=…` (existing store behaviour, not changed here).
- The headless test browser can be slow to react to the first click while the 33 MB car model is still loading (the
  page is busy); wait for `.loader.is-done` before clicking in tests.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-12 | Claude | Initial version: search icon left of Cart on the landing and explorer top bars, searching `/shop?q=` like the store header. |
| 2026-12-14 | Claude | Cart link in both bars is an icon only, with the item count as a badge on it. |
