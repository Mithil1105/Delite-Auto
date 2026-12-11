# Vehicle finder: pick a brand and model, see its products

> Follows `template.md`.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | "Find your fit" vehicle finder and the shop's vehicle view |
| File           | `Documentations MD/vehicle-finder.md`   |
| Branch         | `preet/features/3d`                     |
| Owner          | —                                       |
| Status         | In Progress (`catalog-vehicles` deployed 2026-12-11; website pushed to `preet/features/3d`, not deployed) |
| Created        | 2026-12-11                              |
| Last updated   | 2026-12-11                              |

## Summary

The finder on the landing page lists only the car and bike brands and models that have products. Picking one
opens the shop showing those products. If the model has none, the shop shows everything for the brand and says so.
Picking only Car or Bike works too and lists everything for that kind. The Year field is gone.

## Why

Requested by the user. The old finder used a hard-coded sample list of vehicles and sent the model name to the
shop as a text search, so many choices opened an empty page.

Odoo cannot answer "which products fit this car": only 1 product has a "Model" attribute, its CAR / BIKE tags are
often missing or wrong (some scooters are tagged CAR), and the shop's "Brand" categories are accessory makers
(ALP, GALIO, 4N), not vehicle makes. So the vehicle is read from the **product name**.

## Scope

Included: the finder (`/`), the shop's vehicle view (`/shop`), the matching rules, and a new read-only edge
function. The landing "Trending products" section is not vehicle-specific (see `trending-products.md`).

Not included: no change to Odoo data, to any existing edge function, or to the database. Universal accessories
(perfumes, chargers, care products) are not added to a vehicle's results. `/cars/:slug` pages
(`shop-by-car-models.md`) keep their own name matching.

## Implementation notes

- File: `src/lib/vehicles/registry.ts` — the makes and models the matcher can recognise, with the spellings found
  in real titles ("XUV-3XO" / "3XO", "I - 10", "Vitata Brezza", "Mahendra", "Ritza"). Words that are also ordinary
  words need the make beside them: "Punch" is also a seat-cover design and "Jazz" a horn set.
- File: `src/lib/vehicles/match.ts` — pure functions:
  - `detectVehicles(name)`: every model named in a title (a multi-fit part counts for each). A named model decides
    the make and Car/Bike. With no model, a make name alone ("Mats for Mahindra") counts for the make.
    Bicycles are ignored.
  - Odoo "Model" values are read too. A model the registry does not know is taken from the value itself.
  - `resolveVehicle`: the model's products → else the make's → else everything for Car or Bike (also what
    picking only Car or Bike shows). That is: products naming such a vehicle, then general products whose title
    says car / bike, or, when it says neither, that Odoo tags that way.
- File: `src/lib/vehicles/client.ts` — loads the names from `catalog-vehicles`; if that fails, builds the same list
  from `catalog-products` (8 pages, one at a time). Cached in `sessionStorage` for 5 minutes.
  `getProductsByIds` handles more than 60 ids (the server reads only the first 60): unfiltered pages ask only
  for their own ids; filtered or sorted lists are fetched in batches once and then paged.
- File: `supabase/functions/catalog-vehicles/index.ts` — new. Id, name, CAR/BIKE tags and "Model" values of every
  listed product (same eligibility rules as the product list). 5-minute cache.
- File: `src/landing/sections/Story.jsx` — finder: Brand and Model only, both optional. The button always works
  and shows the number of products. "Popular" chips are the models with the most products.
- File: `src/pages/Shop.tsx` — vehicle view: asks `catalog-products` for the matched ids, so category,
  accessory-brand, sort and search filters still apply on top. Chips remove the model (→ brand), the brand
  (→ all Car or Bike) or Car/Bike (→ whole shop). Using the Car/Bike filter leaves the vehicle view.
- File: `src/landing/App.jsx` — scrolls to `#section` when the landing page is opened from another page, so
  "Change vehicle" (`/#finder`) lands on the finder.
- Removed: `src/landing/data/vehicles.js` (sample vehicles and years).

**New products appear by themselves.** A newly published product whose title names a known vehicle shows up
within about 5 minutes. A **new vehicle model** (not in `registry.ts`) needs one of: a "Model" attribute value on
the product in Odoo, written like "Hyundai Ioniq 5 2025 / Base" (works only with the function deployed), or a
line added to `registry.ts`.

### On phones (900px and narrower)

The heading stays at the top, the 3D car sits in the middle and the form is always visible at the
bottom: Car/Bike, Brand, Model and the submit button, in a compact panel. The popular-car chips are
hidden on phones, and the line under the heading is hidden on screens 740px tall or less. Larger
screens are unchanged.

A first version (same day) hid the form behind a "Select your vehicle" button that opened a floating
window. The user rejected it: it did not show that a car and model could be chosen.

- `src/landing/sections/Story.jsx` (`Finder`): measures the free space between the heading and the
  form and stores it in `store.finderY`.
- `src/landing/three/Scene3D.jsx`: on narrow screens, puts the car in that space and moves it with the
  page around this section, so a scroll that stops early or late does not put it over text or form.
- `src/landing/styles.css`: `.sec--finder` rules at the end of the file.
- `src/landing/shop.css`: the testimonial rating now wraps. It was making the whole page wider than a
  295px screen, which zoomed the page out and clipped "Select brand".

### "Shop carpets" button: the car mats view

The landing's carpets button opens `/shop?collection=car-mats`, headed "Car mats". It lists Odoo's
"Car mats" category (id 59) plus products whose name says they are a car mat or flooring, because many
car mats are not in that category. Scooter mats, neck pillows and desk mats are left out.

- `src/lib/vehicles/mats.ts` (`isCarMat`, tested in `mats.test.ts`), `useCarMatIds.ts`,
  `loadCarMatIds` in `client.ts`, and the `collection` parameter in `src/pages/Shop.tsx`.
- The button's CMS field is now `matsHref` (was `buttonHref`): the published content had the old
  link, a plain search for "mats", saved and would have kept overriding the new one. The admin can
  still change it.
- 2026-12-11, local dev server against live data: 38 products, all car mats or car flooring (some are
  Delite fitting showcases listed as products in Odoo).

## Interfaces / data

- `GET /functions/v1/catalog-vehicles` → `{ products: [{ id, name, types: ("car"|"bike")[], models: string[] }] }`.
- Shop URL: `/shop?vtype=car|bike&make=Hyundai&vmodel=Creta` (`make` and `vmodel` optional).
- `localStorage 'delite.vehicle'`: `{ type, brand, model }` (`model` may be empty; `year` is no longer saved).
- New i18n keys: `shop.vehicleTitle`, `vehicleMakeFallback`, `vehicleNoneFallback`, `vehicleTypeTitle`, `changeVehicle` (en/hi/gu).

## Dependencies

The existing `ODOO_*` edge-function secrets. No new packages or environment variables.

## Testing / verification

- `npx tsc -b`, `npm run build` and `npx vitest run` pass (all pass). New tests:
  `src/lib/vehicles/match.test.ts` (titles copied from the live catalogue) and `client.test.ts`.
- Matcher run over the live catalogue on 2026-12-11: 128 of 429 products matched, 14 car makes and 8 bike makes.
  Both lists (matched and unmatched) were read by eye: the unmatched are universal items.
- Headless browser against the live catalogue, twice: with the function missing (fallback) and with its response
  simulated from the same data. Checked: lists, popular chips, Creta (7), Hyundai (16), a model with nothing
  listed (brand shown with notice), an unknown make (whole shop with notice), a scooter, sorting, the Car/Bike
  filter, "Change vehicle", phone width, only Car / only Bike (256 and 52 products), paging, price sort.
- Deployed 2026-12-11 and called with the public key: 429 products, 40 KB, under 2 s. The local site against it:
  brand list ready about 3 s after the finder appears, no fallback used. This showed that Odoo sends "Model"
  values as "Model: Brezza 2024 / LXI"; the prefix is now stripped.

- 2026-12-11, phone layout, local dev server against live data (Playwright, 295×600, 320×568,
  330×600, 390×844, 412×915, 768×1024, and 1440×900 for desktop): form and car visible, no control
  outside the panel, no clipped select text, no sideways scroll, Toyota selection and submit work,
  100px early/late scroll keeps the car between heading and form, no page errors. Not tried on a
  physical phone.

## Known issues / follow-ups

- Matching is by name, so it is not a fitment guarantee. Variant years are ignored ("Swift 2018" and a newer
  Swift part both show under Swift). The finder's default text still says parts are "guaranteed to fit" (editable
  in Admin → Landing page → Find your fit).
- A product whose title names no vehicle never appears in a vehicle view.
- Hindi and Gujarati strings were written without a native review.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-11 | Claude | Initial version. |
| 2026-12-11 | Claude | The button works with only Car or Bike picked; removed the vehicle from the landing Trending section. |
| 2026-12-11 | Claude | Deployed `catalog-vehicles` and checked it against the live site; strip the "Model:" prefix from Odoo values. |
| 2026-12-11 | Claude | Phones: the form moved into a floating window below the 3D car, which is no longer covered. |
| 2026-12-11 | Claude | Phones: removed the button and floating window; the compact form is shown directly under the car. |
| 2026-12-11 | Claude | "Shop carpets" opens a "Car mats" view of the shop with all car mats. |
| 2026-12-11 | Claude | Committed and pushed to `preet/features/3d`. Website not deployed. |
