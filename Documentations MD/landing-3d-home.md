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
| Last updated   | 2026-12-11                              |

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
