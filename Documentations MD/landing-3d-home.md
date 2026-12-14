# 3D scroll-story landing page ("/") and 3D explorer ("/product")

> Ported from the `delite-auto-2` repo (UniMisk-Erp-Solutions). Follows `template.md`.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | 3D scroll-story landing page at `/`      |
| File           | `Documentations MD/landing-3d-home.md`  |
| Branch         | `preet/features/3d`                      |
| Owner          | —                                        |
| Status         | In Progress (models live in Supabase; frontend verified locally, not merged to `main`) |
| Created        | 2026-12-09                              |
| Last updated   | 2026-12-14                              |

## Summary

The home page `/` is now the 3D landing from `delite-auto-2`: a scroll-driven story around the exact same
`delite.glb` car (hero → find-your-fit → carpets → X-ray top view → interior fly-through → Smart GPS → trending →
reviews → brands → footer). The previous Tailwind home page moved to `/store`.

## Why

The user asked to replace this repo's landing page with the landing/home page (and exact 3D model) of
`https://github.com/UniMisk-Erp-Solutions/delite-auto-2.git`.

## Scope

Included: the landing page (`client/src/*` of the other repo, minus `clone/`, `product/` explorer, `shop/` catalogue),
its three.js scene, the 33 MB `delite.glb`, and the baked floor/sky textures. `/` serves it; `/store` serves the old home.

Also included (round 2): the `/product` 3D explorer (25-part `innova-parts.glb`) and moving BOTH models to a Supabase Storage bucket.

Not included: `/catalogue` page, Express model server, the other repo's Supabase catalogue/newsletter backend, its `src/clone/*` store (this repo already has its own).

## Implementation notes

- `src/landing/` — verbatim copy of the other repo's landing code (`App.jsx`, `Chrome.jsx`, `Sections.jsx`, `three/*`,
  `sections/*`, `components/*`, `data/*`, `config.js`, CSS, `product/glass.js` used by the X-ray). Its CSS is imported by
  `landing/App.jsx`, so it only loads on `/`.
- `src/landing/lib/supabase.js` — **replaced by a stub** (`SUPABASE_ON = false`): the landing uses its built-in sample
  accessories and a local-only newsletter box instead of the other project's `catalog_search` RPC / `newsletter_signups` table.
- `src/landing/modelSource.js` — **replaced**: models load from the public Supabase bucket `models` of THIS project (`${VITE_SUPABASE_URL}/storage/v1/object/public/models/{delite,innova-parts}.glb`; override with `VITE_MODELS_URL`). No local copies are served from `public/`.
- `src/landing/product/*` — the 3D explorer (ProductPage, ProductScene, loadModel, parts.js [25 parts p1–p25], product.css). Routed at `/product` in `src/main.tsx`; `/product` inside the router is a `HardRedirect` (`/product/:slug` is still the store PDP).
- `supabase/migrations/20261209100000_models_bucket.sql` — idempotent public `models` bucket (50 MB limit) + public-read policy.
- `scripts/upload-models.mjs` + `scripts/_env.mjs`, `npm run models:upload` — uploads `supabase/models/*.glb` (git-ignored local copies) with the service-role key from the environment.
- `src/landing/Chrome.jsx` — removed the "3D Explorer" link (page not ported); "All products" → `/shop`.
- `src/main.tsx` — branches on path: `/` lazy-loads the landing, everything else lazy-loads `src/storeEntry.tsx`
  (which imports `index.css` + `App.tsx`), so Tailwind and the landing CSS never mix.
- `src/App.tsx` — `/` route is now `HardRedirect` (full page load, so client-side links to "Home" reach the landing);
  old Home mounted at `/store`. `src/components/HardRedirect.tsx` is new.
- `src/landing/App.d.ts` — type shim so `tsc -b` accepts the JS import.
- Assets: `public/floor/*.jpg` (baked floor/sky); models in `supabase/models/` (git-ignored, upload source only).
- Number plates (front and rear, `/` and `/product`) carry the Delite logo. They are not part of the GLB: `src/landing/three/plates.js`
  draws `PLATE.logo` (the white logo below, set in `config.js`) on a dark plate at runtime, so changing the logo
  needs only a new PNG, no Blender or model re-upload. The PNG should be white on transparent and cropped to the artwork.
- Logo: `public/images/brand/delite-logo-white.png` and `delite-logo-blue.png` (`LOGO` in `config.js`), both 720×290 cropped to the
  artwork so they overlap exactly. The nav on `/` stacks both (`Logo` in `components/Bits.jsx`) and cross-fades them from the existing
  `data-theme` (set by `useTheme` from the section under the nav): white over `sec--dark` and the footer, blue over `sec--light`.
  A new light section must carry `sec--light` or it gets the white logo. `/product` has a light nav, so it shows blue. The loading
  screen and footer are dark and use white. The admin field "Brand name" is now only the logo's alt text on the nav.

## Interfaces / data

URL changes: `/` = landing, `/store` = previous home. No API changes. Landing query params from the original still work
(`/?section=4`, `?flip=1`, `?up=z`, `?double=1`).

## Dependencies

New packages: `three@^0.170`, `@react-three/fiber@^9` (v9 because this repo is on React 19; the source repo used v8 on React 18),
`three-mesh-bvh@^0.9.18`. No new env vars.

## Testing / verification

- `npx tsc -b` clean; `npm run build` succeeds.
- Dev server: `/` renders the black SUV hero, scrolling to `#interior` / `#gps` shows the dashboard GPS scene (1 canvas, no new console errors).
- `/shop` still renders the store.
- Not done: full visual comparison against the source repo; mobile/low-GPU behaviour; Playwright visual baselines
  (`tests/visual`) may need updating because `/` changed.

## Live products (2026-12-10)

All sample products were removed. `src/landing/data/live.js` reads the same `catalog-products` Edge Function (Odoo) as the store.

- Trending grid: tab "Trending" = admin Merchandising "trending" ids, else Odoo category 18; other tabs Car, Bike, Car Mats (59), Car Care (17). Cards link to `/product/<slug>`.
- Interior pins, GPS banner and `/product` explorer parts use fixed Odoo template ids (418, 112, 344, 288, 277, 93, 262, 283, 422). Parts without a matching catalogue product link to `/shop?q=<part>` and show no price. The ambient-light pin was removed (no product).
- "Add to cart" became "View" (variants are chosen on the product page); nav Cart shows the real cart count and opens `/cart`. Finder submit opens the shop's vehicle view (see `vehicle-finder.md`). Fake countdown, MRP, ratings and "5,950+" were removed.
- Deleted `data/products.js`, `data/catalog.js`, `components/ProductArt.jsx`.
- Still sample content: testimonials (`data/reviews.js`), and the stats cards.
- Verification: `tsc -b` and `npm run build` pass; the ids resolve against the live API. Not visually verified in a browser.

## Editing from the admin (2026-12-10)

Admin → Website → Homepage → **Landing page** tab (`/admin/website/landing`, owner/admin/content) edits every text, link, number card, review, service point, footer contact, pinned product and explorer part product of `/` and `/product`, with Save Draft / Publish. Stats, testimonials, services and brand strip can be hidden. Not editable: 3D models, camera, pin positions, brand logos. The finder's vehicle list is built from the listed products (`vehicle-finder.md`).

- `src/data/landingContent.ts` — fields + defaults + merge (links restricted to safe schemes); test `landingContent.test.ts`.
- `src/landing/content.jsx` — loads the published CMS section, falls back to defaults after 3 s.
- `src/admin/pages/website/LandingPage.tsx` — the form.
- `supabase/migrations/20261210100000_landing_page_cms.sql` — CMS page `landing`. **Applied to the live project 2026-12-10**; the public read of the `landing` page was verified.
- Changed defaults: footer shows the store phone/email; dead footer links now go to real pages; the newsletter box (saved nothing, promised ₹200) was removed; `data/reviews.js` and `lib/supabase.js` deleted.

## Deployment steps (DONE 2026-12-09)

1. Bucket migration `20261209100000_models_bucket.sql` applied live (Management API SQL endpoint). 2. `npm run models:upload` uploaded `delite.glb` (32.1 MB) and `innova-parts.glb` (26.8 MB) to the public `models` bucket. 3. Verified: both public URLs return 200/206 with CORS `*`, and `/` and `/product` load them in the dev server. The frontend code itself is still uncommitted/undeployed, so the live website is unchanged.

## Known issues / follow-ups

- Landing JS chunk is ~1 MB (three.js) and the model is 33 MB (static, from `public/`). Consider a CDN / Supabase Storage bucket.
- Many store links/nav still point to `/` for "Home" and now reach the landing; `/store` is the old home.
- `vercel.json` CSP was not changed; verify the model loads on a deployed preview.
- Pinned Odoo ids must be updated if those products are unpublished.

## Smart GPS banner on phones (2026-12-11)

At 900px and narrower the heading and text sit on top, the dashboard display in the middle, and the
price and two buttons (side by side) at the bottom.

- The camera widens its view until the whole display fits (88% of the width), and aims at the
  display's middle. Wider screens keep the original framing.
- The dark layer behind the text now leaves the display's band clear, so the screen is not dimmed.
- `useClearSpace` (`src/landing/interaction.js`) measures the free space for both this section and
  "Find your fit"; the camera reads it from `store.clear`.
- Checked on the local dev server at 295×600, 320×568, 330×654, 390×844, 768×1024 and 1440×900,
  including a 110px early and late scroll. Not tried on a physical phone.

## Swipe rows on phones and upright tablets: Trending products and Shop by your car (2026-12-12)

At 560px and narrower, and on tablets held upright (see "Upright tablets" below), the Trending cards and the car
tiles are each one swipe row instead of a long column (Trending) or a grid (cars). Both use the same `SwipeRow`
component, so they behave the same. The sizes in this list are the phone's.

- Up to eight cards in a row, each about 56% of the screen wide (150–220px) and smaller inside: a fixed
  5:4 picture box (tall photos no longer stretch the row), name limited to two lines, smaller price and
  "View" button. The next card peeks in from the right so it is clear the row scrolls.
- No scrollbar. Scrolling snaps card by card (`scroll-snap-type: x mandatory`); the first and last cards
  line up with the page text. Swiping sideways stays inside the row; swiping up or down over it still
  scrolls the page.
- Dots under the row, one per place the row can rest: an item's left edge at the page margin, plus the
  very end. The active dot (a wider dark pill) follows the scroll; tapping a dot scrolls there (smooth, or
  instant with reduced-motion). Dots are small (5px, the active pill 12px) and 14px apart, in cells 14px wide by 24px tall
  (narrower only if many would not fit), labelled "Show product N of M". They were 7px/20px and 24px apart; the
  cells are narrower than the 24px touch-target guideline on purpose (the row itself is swiped, the dots are a
  secondary control).
- Why "places" and not just items: a row can never scroll the last items to the left edge. With big cards
  (Trending, 8 cards) that costs nothing, so there is exactly one dot per product. With small tiles (cars, 12
  tiles, about 2.5 on screen) the last two tiles are both seen at the end, so they share the last dot: 11
  dots for 12 cars, and every dot is reachable.
- Changing the tab (Trending / Car / Bike / Car Mats / Car Care) starts again at the first card.
- Shop by your car on phones: 12 small tiles (about 2.5 on screen, 97–150px wide with a smaller make and
  model label), no scrollbar, snapping, 11 dots. Wider screens keep the 3/4/6-column grid.
- Landscape tablets, phones turned sideways and desktops keep the existing grids (Trending: 2 columns up to 900px, 3 up to 1100px, 4 above).
- Code: `SwipeRow` (scroll, snap points, dots), `ProductSwipe` and `CarsByModel` in
  `src/landing/sections/Shop.jsx` (chosen by `useSwipe()`, which reads `SWIPE_QUERY` from `interaction.js`); styles `.pswipe`, `.pswipe--cars` and
  `.pdots` in `src/landing/shop.css`.
- Checked on the local dev server with real touch events at 390×844, 340×580, 320×568, 295×600 and 430×932:
  Trending shows eight cards and eight dots (one swipe moves one card and one dot); the car row shows 12
  tiles and 11 dots; both reach the end and every dot scrolls to its place; no sideways page overflow, no
  scrollbar; 768×1024 and 1440×900 unchanged. `tsc -b`, `vitest` (399 passed) and
  `npm run build` pass. Not tried on a physical phone.

## Upright tablets (2026-12-12)

iPad mini, iPad, iPad Air/Pro 11" and iPad Pro 12.9" held upright (about 744–1100px wide, taller than wide) get the
same page as a phone, one step bigger. Landscape tablets and desktops are unchanged. Phones in landscape
(for example 844×390) also keep the grid: they are too short for a row of tall cards.

- Two conditions, written once in `src/landing/interaction.js` and repeated in CSS (search "portrait" in
  `styles.css`; change them together):
  - `COMPACT_QUERY` = `(max-width: 900px), (max-width: 1100px) and (orientation: portrait)` (since 2026-12-12 narrower, see "Tablets held sideways and open foldables" below): the stacked story
    pages (finder, GPS, carpets, interior), the top-bar fade, `usePageSettle` and `useClearSpace`. This used to be
    only `max-width: 900px`, so an iPad Pro 12.9" upright (1024px) got the desktop text layout while the 3D camera
    already used its phone placement (the car sat on top of the finder's "Popular" chips); it now matches.
  - `SWIPE_QUERY` = `(max-width: 560px), (max-width: 1100px) and (orientation: portrait)`: the shop swipe rows and
    the "View all" links. `useSwipe()` in `Shop.jsx` follows it live, so turning a tablet switches layouts
    without a reload. The header's link row is now chosen by a class (`shead--more`) instead of a width.
- Sizes (561px and up, `@media (min-width: 561px)` in `shop.css`), phone → tablet: product cards 150–220px →
  214–272px wide (about 3 on screen, the next peeking in), name 0.85 → 0.95rem, price 1 → 1.125rem, "View" button
  34 → 38px high; car tiles 96–150px → 150–192px (3.5 on screen), labels 0.62/0.85 → 0.68/0.95rem; gaps 12 → 16px
  (cars 10 → 14px); dots 5px → 6px, active pill 12 → 14px, pitch 14 → 16px, cells 24 → 28px tall; "View all" text
  13 → 15px, arrow 14 → 16px, same place (top right, flush with the page margin, no border or background).
- Finder and GPS pages (`styles.css`, upright tablets only): finder panel padding 14 → 20px, tabs 34 → 38px, selects
  44 → 50px, button 48 → 54px; GPS text 0.95 → 1.05rem, buttons 48 → 54px high.
- Checked on the local dev server (Chromium, touch) at 744×1133, 768×1024, 820×1180, 834×1194 and 1024×1366: swipe
  rows and links shown, no sideways overflow, links end exactly at the page margin, the last dot reaches the end of
  the row and a middle dot scrolls to its place. Phone (390, 320), landscape tablet (1180×820, 1024×768), phone in
  landscape (844×390) and desktop (1440×900) re-checked unchanged; turning a tablet portrait → landscape → portrait
  switches grid ↔ swipe rows live. Not tried on a physical iPad.

## Upright tablets: car size and the car left behind the "Numbers" section (2026-12-12)

Two problems found on iPad-shaped screens (768×1024, 820×1180, 1024×1366) after the layout work above.

- **Toy-sized car.** `Rig` in `three/Scene3D.jsx` backs the camera off by `1.78 / aspect` (at most 2.4×) so the car fits a
  narrow screen. That keeps the car's share of the screen width the same as on a 16:9 desktop (about half). On a
  phone the 2.4× cap makes it about 85%; an upright tablet is wider, so it got the desktop share: a small car
  floating in a big page (carpets page, hero, finder). The constant is now `fitK`: 1.78 up to aspect 0.58 (phones, so
  phones are exactly as before), easing down to 1.18 by 0.68 (all iPads), back to 1.78 by 1.05 (squarer and
  landscape shapes). Car width as a share of the screen at 768×1024: hero 52% → about 78% (phone: about 83%), carpets
  about 34% → 50% (phone about 54%), finder front view about 28% → 45% (phone about 48%).
- **Car behind "Numbers that speak for us".** The 3D scene used to switch off 0.6 of a screen after the Trending
  section's top (`HIDE_AFTER_VH`). That suited desktop, where Trending is over 1.4 screens tall. On phones and
  tablets Trending plus Shop by your car are now short (about 1.1 screens), so the dark "Numbers" section scrolled
  into view while the scene was still on, and the car (parked mid-screen on portrait) showed through it, between the
  heading and the cards. `useScrollProgress` (`interaction.js`) now switches the scene off as soon as the top of
  Trending reaches the top of the screen, which is when the opaque Trending section covers everything the scene can
  show (the old delay is kept only if there is no Trending section). Measured at 390×844, 768×1024, 820×1180 and
  1440×900: the scene is off before the "Numbers" section appears at every size. Scrolling back up turns it on again
  with no jump (the camera keeps following the scroll while the scene is off).
- Not changed (seen, same on phones): the cabin render ends about 8% above the bottom edge on the interior page, leaving
  a dark strip under "Shop all interior".

## The car can no longer show over the shop sections (2026-12-12)

After the `hideFrom` fix above the user still saw the car over "Numbers that speak for us" and Reviews in a wide upright
window (about 900px+ wide, tall; the numbers cards three across). The picture was reproduced by forcing the scene on and
raising the canvas above the page: the car at its exit pose over the stats cards, exactly as in the screenshot. In
every normal run `store.hidden` was already true there, so the cause on that machine is not known (a stale open tab is
possible; a hard refresh, Ctrl+Shift+R, is the first thing to try). Two guards now make it impossible regardless:

- `.sec--shop` (`shop.css`) has `z-index: 2`: every shop section (Trending, Shop by car, Numbers, Reviews, …) paints
  above the fixed 3D canvas (`.stage`, z-index 1). Before, sections with `z-index: auto` painted *below* the canvas, so
  a visible car showed over their backgrounds.
- `useScrollProgress` (`interaction.js`) toggles the class `scene-off` on `<html>` whenever the scene is switched
  off, and `styles.css` has `html.scene-off .stage, html.scene-off .veil { visibility: hidden; }`, so the canvas and
  veil are not drawn at all in that state. The class and `store.hidden` are cleared when the page unmounts.

## Tablets held sideways and open foldables (2026-12-12)

iPads held sideways, an unfolded Galaxy Fold / Pixel Fold / Surface Duo and any landscape window at least 760px wide
and 560px tall are laid out like a desktop (text beside the car), made to fit their size so nothing overlaps.

- **Which screens are "phone layout".** `COMPACT_QUERY` (`interaction.js`, repeated in `styles.css`) is now
  `(max-width: 759px), (max-width: 900px) and (max-height: 559px), (max-width: 1100px) and (orientation: portrait)`:
  narrow screens, phones held sideways (short), and upright tablets. Before, everything up to 900px wide was "phone", so a
  Pixel Fold open (841×701) or an 800×600 window got the stacked phone pages. The two phone-only short-screen blocks use
  `(max-width: 759px) and (max-height: 740px), (max-width: 900px) and (max-height: 559px)`. The explorer's (`product.css`)
  phone rules follow the same split.
- **Top bar.** Tablets held sideways (width up to 1200px, or touch screens up to 1400px, so iPad Pro 12.9") and narrow
  desktop windows show three links, Cars, Bikes and 3D Explorer (`.is-key`, set in `NavLinks` by address or name, the first
  three if an edited list matches none); the menu has the rest. Wider desktops still show all eight; phones and upright
  tablets show none (compact rule). The search icon, Cart and menu button stay.
- **Car placement.** `Rig` in `three/Scene3D.jsx` used `sideK = clamp((aspect - 1) / 0.6, 0, 1)`, which is only 0.55 at
  4:3: the car sat halfway between the desktop's right-hand place and the centre and touched the finder form
  (about 20px of overlap at 1024×768). Pages that are not in the stacked layout now use `smooth(0.95, 1.15, aspect)` (full
  side placement from about 1.15); the stacked pages keep the old ramp. The Rig reads `COMPACT_QUERY` with `matchMedia`.
- **Smart GPS display.** The display grows with the screen height, so on squarer screens it ran under the text (about
  10px at 1104×884). `Rig` now widens the view until the display takes at most about 46% of the width (`wideSide`); on
  16:9 and wider this changes nothing (the display is about 40% there).
- **Interior heading.** On 3:2 and squarer landscape screens the rear-view mirror is closer to the text, and the heading
  ran into it (1366×1024). `.interior__head` is capped at `50vw - 10vh - gutter - 20px` there (`styles.css`).
- Checked (touch emulation, headless Chromium, every section from the hero to the footer, or the finder / interior / GPS
  pages for the tightest sizes): 1024×768, 1180×820, 1366×1024 (full walks), 1104×884 and 841×701 (finder, interior,
  GPS): three-link bar, side-by-side pages, no overlaps, no horizontal scroll. The store header (Tailwind) was measured at
  841, 1024, 1133, 1180 and 1366 wide: no overlaps, "Our Story" shown.
- Not walked end to end: 1133×744 (iPad mini), 1114×705 (Surface Duo spanned), 800×600 (the headless run was stopped).

## Hero backdrop fades into the black (2026-12-12)

While scrolling from the hero to "Find your fit" the twilight backdrop (`hero-sky.jpg`, a 90° × 46° picture on a dome
around the camera, `three/Floor.jsx`) showed a hard vertical edge against the black page: the picture is only that
wide, so its left or right side swung into view as the camera turned, before the sky had finished fading.

- The dome's fragment shader now fades the picture's sides and top into the page background over the same number
  of degrees on every side (`uFeather`, in `DOME_FRAG`). The soft band is `FEATHER * (1 - h)` of the picture's
  width, where `h` is the existing "hero factor" (1 on the side view, 0 once the camera has moved on). So the hero
  shot is exactly as before (band 0, its edges are off screen) and the band widens as the page scrolls on.
- Checked at 1440×900, 390×844 and 1024×1366 over eight scroll positions between the hero and the finder: no hard
  edge at any of them; the hero frames are unchanged.

## Dashboard banner shows the real product, and borderless "View all" links (2026-12-14)

- **Heading, price and button** now all come from the product chosen under Admin → Website → Landing Page → "5 · Dashboard
  banner" (default Odoo template 288, the 11.5" Toyota Innova Hycross multimedia player). The heading is the product's own
  name; "View product" opens its product page. Only the spaces inside brackets in the Odoo name are tidied.
- New field `gps.heading` replaces `gps.title`: empty (the default) shows the product's name, any text overrides it. The
  old key is ignored on purpose, so the slogan already saved in the published content does not hide the name.
- A product name is longer than a slogan, so it has its own smaller size (`.h2--product`), smaller again on phones.
- "View all accessories" and "View all cars" have **no border or fill on any screen** (`.btn--text` replaces
  `.btn--outline-dark`): words and an arrow, underlined on hover.
- Blog sections were added below Trending products and below Testimonials: see `landing-blog-sections.md`.
- Checked in a headless browser at 1440×900, 820×1180, 740×360, 390×844 and 320×568. On a 740×360 phone held sideways
  there is little room for the dashboard display, so it sits dimly behind the price, as the compact layout does there.

## Hero on phones and upright tablets (2026-12-14)

Asked by Preet: on phones the hero text and buttons looked big and the heading sat close to the top bar; on an upright
iPad the whole block sat too high.

- **Phones (560px and narrower)**: heading 36px, sentence 14px, buttons 42px high and side by side instead of full
  width. The block starts lower (112px to 150px, by screen height). On a 320×568 screen the second button used to lie
  over the car; it no longer does.
- **Upright tablets (561px to 1100px, portrait)**: the block sits in the upper part of the screen, clear of the bar
  (`padding-top: calc(32svh - 100px)`; the first try, `40svh - 110px`, was too low). Sizes unchanged.
- Desktop and sideways layouts are unchanged. All in `src/landing/styles.css`, scoped to `.sec--hero`.
- Checked at 320×568, 360×640, 375×667, 390×844, 430×932, 744×1133, 768×1024, 820×1180 and 1024×1366: no overlap with
  the car and no sideways scroll. Not checked on real devices.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-09 | Claude | Initial port of the 3D landing from delite-auto-2; old home moved to `/store`. |
| 2026-12-09 | Claude | Added `/product` 3D explorer; models now served from the Supabase `models` bucket (migration + upload script added); local public/models copy removed. |
| 2026-12-09 | Claude | Bucket migration applied and both models uploaded to the live Supabase `models` bucket; verified /  and /product load them. |
| 2026-12-10 | Claude | Replaced sample products with live Odoo catalogue, linked to product pages; removed mock product data. |
| 2026-12-10 | Claude | Navbar on `/` and `/product` now lists pages (Home, Cars, Bikes, Shop by Brands, Deals & Offers, 3D Explorer, Our Store, Contact Us) instead of in-page scroll links; links collapse into the menu at 1200px and below. Build passes; not visually verified. |
| 2026-12-10 | Claude | Fixed missing brand logos in the landing marquee (copied `public/brands/`; Royal Enfield, Hero, Yamaha, Ola use existing logos). |
| 2026-12-10 | Claude | Landing and explorer content editable from the admin (CMS page `landing`); migration written, not yet applied. |
| 2026-12-10 | Claude | Applied the `landing` CMS migration to the live Supabase project. |
| 2026-12-10 | Claude | Vehicle finder: dropdown options readable on dark; clearer, stronger finder button. |
| 2026-12-10 | Claude | Trending section: solid black and above the 3D car (no more text over the model); vehicle line no longer stays invisible. |
| 2026-12-10 | Claude | Trending: light design restored (still above the 3D car); loading placeholders, 20 s timeout + retry; chosen vehicle matched by model name (Odoo has no fitment tags), false "Fitment guaranteed" line replaced. |
| 2026-12-10 | Claude | Hidden sections (admin switch) no longer leave a side dot or footer link. |
| 2026-12-11 | Claude | Number plates show the supplied Delite logo instead of typed "DELITE" lettering; verified front and rear on the local dev server. |
| 2026-12-11 | Claude | Replaced the typed "DELITE" wordmark (nav, footer, loading screen) with the supplied logos: white on dark, blue on light, cross-fading with the section. |
| 2026-12-11 | Claude | Vehicle finder rebuilt: only brands/models with products, no Year, brand fallback, hash links from other pages (details in vehicle-finder.md). |
| 2026-12-11 | Claude | Trending section headed "Trending products", no longer tied to the chosen vehicle; products come from Admin → Product lists → Trending (trending-products.md). |
| 2026-12-11 | Claude | Added "Shop by your car" after Trending products (12 car tiles linking to `/cars/:slug`; details in shop-by-car-models.md). |
| 2026-12-11 | Claude | Removed the borders around the section labels, the cart button (landing and explorer) and the car tiles. |
| 2026-12-11 | Claude | Phones: "Find your fit" shows the car, with the finder in a floating window below it (details in vehicle-finder.md). |
| 2026-12-11 | Claude | Phones: finder form shown directly under the car (replaces the floating window); testimonial rating wraps so very narrow screens are not zoomed out. |
| 2026-12-11 | Claude | Fade-in text is now watched even when created after load: the finder heading could stay invisible after a development hot reload (`interaction.js`, `useReveal`). |
| 2026-12-11 | Claude | "Shop carpets" button opens the car mats view (field renamed to `matsHref`; details in vehicle-finder.md). |
| 2026-12-11 | Claude | Smart GPS banner on phones: whole dashboard display visible and undimmed, content laid out around it. |
| 2026-12-11 | Claude | Phones: the landing top bar has a solid background (dark or light to match the section), so scrolled text no longer prints over the logo; stronger dark behind the GPS price. |
| 2026-12-11 | Claude | Committed and pushed to `preet/features/3d`. Website not deployed. |
| 2026-12-12 | Claude | Phones: Trending products are a smaller-card swipe row with no scrollbar and one dot per product (`ProductSwipe`, `.pswipe`, `.pdots`). |
| 2026-12-12 | Claude | Phones: Shop by your car is a swipe row of small tiles with dots too; the swipe code is one shared `SwipeRow` (dots are one per place the row can rest). |
| 2026-12-12 | Claude | Buttons are the Delite logo blue instead of orange (`--btn` tokens in `styles.css`); details in button-colour-logo-blue.md. |
| 2026-12-12 | Claude | Phones: the top bar no longer shows a black strip over the hero. Its background is see-through at the top of the page and fades in over the first 32px of scroll (`--nav-a`, set in `Chrome.jsx`, used by the phone rule in `styles.css`), so scrolled text still never prints over the logo. Desktop unchanged. |
| 2026-12-12 | Claude | Phones: the five story pages (home, finder, carpets, interior, GPS) are eased onto their top when scrolling comes to rest within 64px of it (`usePageSettle` in `interaction.js`, on `scrollend`; never while a wheel or finger is moving; shop area untouched). Before, a page could rest 40-60px lower, leaving a big gap under the top bar and cutting off the finder button or the GPS price/buttons. No spacing values were changed. CSS `scroll-snap` was tried first and removed: it stopped a mouse wheel from leaving a page. |
| 2026-12-12 | Claude | Phones: the swipe-row dots (Trending products and Shop by your car) are smaller and closer: 5px dots, 12px active pill, 14px apart (were 7px, 20px, 24px apart); less space above them. Tapping and swiping re-checked at 390px and 320px. |
| 2026-12-12 | Claude | Phones (560px and narrower): "View all accessories" (Trending) and "View all cars" are plain text links (no border, no background, 13px text, 14px arrow) at the top right of their section, on the label line above the cards (`MoreLink`, `.vlink`, `.shead__top` in `Shop.jsx` / `shop.css`). Trending's old button below the dots is gone on phones. Tablet and desktop keep the bordered buttons where they were. |
| 2026-12-12 | Claude | Upright tablets (iPad mini to iPad Pro 12.9") get the phone layout one step bigger: shop swipe rows with dots, borderless top-right "View all" links, larger finder/GPS controls. Shared `COMPACT_QUERY` / `SWIPE_QUERY` in `interaction.js`, `useSwipe()` in `Shop.jsx`, class `shead--more`; landscape tablets and desktop unchanged. |
| 2026-12-12 | Claude | iPad Pro 12.9" upright (1024px) now uses the stacked story pages too (the desktop text layout used to sit under a phone-placed car); the `max-width: 900px` story rules also match `(max-width: 1100px) and (orientation: portrait)`. |
| 2026-12-12 | Claude | Hero backdrop (`three/Floor.jsx`): the sky picture's hard side edge, visible while scrolling to "Find your fit", now fades into the black (`uFeather`); hero shot unchanged. |
| 2026-12-12 | Claude | Upright tablets: the 3D car is sized for the screen width (`fitK` in `Scene3D.jsx`: car about 78% of the width in the hero instead of 52%; phones unchanged). |
| 2026-12-12 | Claude | Fixed the car showing through the "Numbers that speak for us" section on phones and tablets: the 3D scene now switches off when Trending reaches the top of the screen (`hideFrom` in `interaction.js`), not 0.6 of a screen later. |
| 2026-12-12 | Claude | The car can no longer show over the shop sections: `.sec--shop` got `z-index: 2` (above the fixed 3D canvas) and `useScrollProgress` adds `html.scene-off`, which hides `.stage` and `.veil`, whenever the scene is switched off. |
| 2026-12-12 | Claude | Top bar: search icon left of Cart on the landing and the explorer (`NavSearch.jsx`, `navpages.css`); the bar does not slide away while its field is open. Details in landing-nav-search.md. |
| 2026-12-12 | Claude | The `/about` link is labelled "Our Story" (was "Our Store"): default in `landingContent.ts`, store header text (`nav.ourStory` in `en.ts`/`hi.ts`/`gu.ts`), and `mergeLandingContent` renames an already published "Our Store" `/about` link (the published landing content still had the old name). Test added in `landingContent.test.ts`. |
| 2026-12-12 | Claude | If the 3D model cannot be shown the page falls back to the classic home page `/store` (details in landing-3d-fallback.md). The "placeholder car" badge was removed. |
| 2026-12-12 | Claude | Tablets held sideways, open foldables and landscape windows 760×560 and up use the desktop layout: narrower `COMPACT_QUERY`, car placed fully beside the text on 4:3 and squarer screens, GPS display kept clear of the text, interior heading kept clear of the mirror, three links (Cars, Bikes, 3D Explorer) in the top bar. |
| 2026-12-14 | Claude | Dashboard banner heading is the featured product's name (admin can override); "View all accessories" / "View all cars" have no border on any screen; two blog sections added (landing-blog-sections.md). |
| 2026-12-14 | Claude | Models load from the device after the first visit, no repeat loading screen, the 3D layer fades in, published text is kept locally, and the stand-in car `PlaceholderCar.jsx` is removed (landing-3d-model-cache.md). |
| 2026-12-14 | Claude | The 3D car carries the Delite "D" on the steering wheel and front grille (landing-3d-delite-badge.md). |
| 2026-12-14 | Claude | Hero: smaller text and side-by-side buttons on phones with more room under the top bar; block moved to just above the middle on upright tablets. |
| 2026-12-14 | Claude | Upright tablets: hero moved up. Removed the thin grey line between two light shop sections on scaled screens: the second one overlaps by 2px (`shop.css`); the black page showed through the sub-pixel join. |
