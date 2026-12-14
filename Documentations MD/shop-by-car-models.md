# Shop by Your Car (home section + car pages)

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | "Shop by Your Car" home section, `/cars` index and `/cars/:slug` accessory pages |
| File           | `Documentations MD/shop-by-car-models.md` |
| Branch         | main; landing-page section on `preet/features/3d` |
| Owner          | Claude                                   |
| Status         | Pages are on `main` and `preet/features/3d`; landing-page section pushed to `preet/features/3d`, not deployed |
| Created        | 2026-10-21                               |
| Last updated   | 2026-12-14                               |

## Summary

A homepage section with 12 car-model tiles (cut-out car images) and a "View All" link. Each tile
opens a page listing the accessories for that car from every brand, with brand filter chips.

**On `preet/features/3d` (2026-12-11):** the 3D landing replaced the old home page at `/`, so the
section was only visible on `/store`. The landing now has its own "Shop by your car" section, directly
after Trending products.

## Why

The user asked for a "Shop by Cars" section on the homepage with small car images (at least nine),
a see-all button, and a click-through to a page showing the accessories available for that car
across all brands.

## Scope

In scope: the section, `/cars`, `/cars/:slug`, 12 car images, translations (en/hi/gu), SEO route
default, photo credits.

Not in scope / deliberate limits:
- **No real fitment data.** Only 1 of 355 Odoo products has a "Model" attribute value. Car pages
  match the model name against Odoo product names instead (see below), so a car page shows products
  *named for* that car (mats, seat covers, dash-cam kits) and multi-model listings that name it.
  Universal products (e.g. an air pump) do not appear.
- **Not CMS-managed.** The section has no row in the admin Homepage editor (cannot be hidden or
  reordered there); its default position is right after "Shop by Brands". Its title is overridable
  via a `car-models` CMS section only if one is added later.
- **Images (updated 2026-10-22):** all twelve are client-supplied pictures with the background removed (imgly cut-out,
  trimmed, 720px webp). The Creta is the earlier plate-free version and was deliberately left unchanged.

## Implementation notes

- File: `src/data/carModels.ts` — the 12 models (slug, make, name, image, name-search `query`,
  client-side `match` regex, photo credit). Order: Creta, Innova Hycross, Swift, Ertiga, Thar,
  XUV 3XO, Seltos, Nexon, Brezza, Baleno, Fronx, Amaze — chosen because each appears in real
  product names. Punch and Scorpio-N were dropped (no usable CC photos on Commons).
- File: `src/components/home/CarModelGrid.tsx` — tile grid (2/3/4 columns), shared by Home and `/cars`.
- File: `src/pages/Home.tsx` — new `car-models` block + `DEFAULT_ORDER` entry; `sectionPosition()`
  places it half a step after `brands` when the CMS supplies display orders for the other sections.
- File: `src/pages/CarModels.tsx` — `/cars` index + collapsible photo credits.
- File: `src/pages/CarModelPage.tsx` — `/cars/:slug`: fetches up to 5×60 products via
  `catalogService.getProductsPage({ q: model.query })`, keeps names matching `model.match`, drops
  bike-only products (a bicycle lock named "Creta" matched), dedupes, then brand chips filter
  client-side (brand = Odoo brand category; unclassified = "Other"). Loading, error/retry and empty
  states included. Unknown slug redirects to `/cars`.
- File: `src/App.tsx`, `src/components/SeoHead.tsx`, `src/i18n/{en,hi,gu}.ts` — routes, `cars` SEO
  default, `home.carModelsTitle` and a `carModels` string group (hi/gu are my translations — have a
  native speaker check).
- Files: `public/images/cars/*.webp` — transparent cut-outs (background removed locally with
  `@imgly/background-removal-node`, windows filled, WebP ~35–80 KB each). Right-facing photos were
  mirrored (Swift, Brezza, XUV 3XO); readable number plates were blurred (Thar, Baleno, XUV 3XO,
  Fronx, Swift, Brezza; Nexon's was already blurred in the source).

### Landing-page section (`preet/features/3d`)

- File: `src/landing/sections/Shop.jsx` — `CarsByModel` (section id `cars`): the 12 tiles from
  `carModels`, each a plain link to `/cars/:slug`, and a "View all cars" button to `/cars`. The landing
  uses its own CSS, so it does not reuse `CarModelGrid.tsx`.
- Files: `src/landing/Sections.jsx`, `src/landing/Chrome.jsx` (section order and side dot),
  `src/landing/shop.css` (`.cargrid`, `.ctile`; 6/4/3/2 columns).
- File: `src/data/landingContent.ts` — group `cars`: Admin → Website → Landing Page can hide the
  section and edit its label, heading and button. The cars and photos stay in code.
- Phones (560px and narrower) and tablets held upright (up to 1100px wide, taller than wide; a step bigger, about 3.5 tiles
  on screen): the tiles are one swipe row (about 2.5 small tiles on screen, no scrollbar,
  snapping) with dots below instead of the two-column grid. Same `SwipeRow` component as the Trending
  products row; styles `.pswipe--cars`. Details in `landing-3d-home.md`.
  On phones and upright tablets "View all cars" is a plain text link (no border or background) at the top right of the
  section, on the label line above the tiles; landscape tablets and desktops keep the bordered button in the header.

## Interfaces / data

Routes: `/cars`, `/cars/:slug`. To add a car: drop `public/images/cars/<slug>.webp`, add an entry to
`carModels` (home shows all entries; the grid is 4 across on desktop, so use multiples of 4 (12 = 3 full rows)).

## Dependencies

Live Odoo catalog (`catalog-products` Edge Function). The earlier Wikimedia (CC BY-SA) photos were replaced by client-supplied images, so
no attributions are needed now; the optional `credit` field and the /cars "Photo credits" block (hidden when empty) remain.

## Testing / verification

- `tsc -p tsconfig.app.json --noEmit` clean.
- Headless Chromium (Playwright) against `localhost:5176`: homepage renders the section with 12
  tiles; clicking Creta opens `/cars/hyundai-creta`; no console errors. Every car page returned
  products: Creta 6, Innova 7, Swift 5, Ertiga 4, Thar 4, XUV 3XO 2, Seltos 4, Nexon 2, Brezza 2,
  Baleno 2, Fronx 1, Amaze 3. Mobile (390px) screenshots checked for home section and Creta page.
- No automated spec added.

- 2026-12-11, landing section, local dev server against live data (Playwright, 1440px and 390px): 12
  tiles, no broken images, no sideways scroll, Creta tile opens `/cars/hyundai-creta`, no page errors.
  Products per car page: Creta 7, Innova Hycross 8, Swift 6, Ertiga 4, Thar 4, XUV 3XO 3, Seltos 4,
  Nexon 4, Brezza 3, Baleno 2, Fronx 1, Amaze 4. `tsc -b` clean.

## Known issues / follow-ups

- Real fitment: if Odoo products get "Model" attribute values, switch `CarModelPage` to the
  `fitment` filter and drop name matching.
- The `/store` section is not editable from the admin (the landing one is, except the cars); images are static files.
- The 12 cars are a fixed list. The landing finder, by contrast, lists vehicles from the catalog
  (vehicle-finder.md) and matches product names with its own rules, so counts can differ between the two.
- Some cut-outs are imperfect at full size (Amaze rear is cropped in the source photo; Fronx has a
  small edge artefact). Replace with proper renders when available (same filename).

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-10-21 | Claude | Initial version                          |
| 2026-10-22 | Claude | Replaced 11 car images with client-supplied pictures (background removed); Creta kept; Wikimedia credits removed. |
| 2026-10-21 | Claude | Desktop grid changed from 6 to 4 tiles per row at the user's request (lg:grid-cols-4) |
| 2026-12-11 | Claude | Added the section to the 3D landing page (after Trending products), editable under Admin → Website → Landing Page. |
| 2026-12-11 | Claude | Car tiles no longer have a border (landing section, `/cars`, `/store`). |
| 2026-12-11 | Claude | Committed and pushed to `preet/features/3d`. Website not deployed. |
| 2026-12-12 | Claude | Landing section on phones: swipe row of small tiles with dots (landing-3d-home.md). |
| 2026-12-12 | Claude | Phones: "View all cars" moved to the top right of the section as a plain text link (landing-3d-home.md). |
| 2026-12-12 | Claude | Landing section: the swipe row and the plain "View all cars" link also apply to tablets held upright (iPad mini to iPad Pro 12.9"), a step bigger (landing-3d-home.md). |
| 2026-12-14 | Claude | 3D landing: "View all cars" is plain text with an arrow on every screen size (no border or fill). |
