# Buttons in the Delite logo blue (was orange)

> Follows `template.md`.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Orange buttons changed to the Delite logo blue |
| File           | `Documentations MD/button-colour-logo-blue.md` |
| Branch         | `preet/features/3d`                      |
| Owner          | —                                        |
| Status         | Done (verified locally; not deployed). Open question: whether the blue is bright enough on the black sections — alternatives listed below |
| Created        | 2026-12-12                              |
| Last updated   | 2026-12-12                              |

## Summary

Every orange button now uses the Delite logo blue `#090f7e` (sampled from `public/images/brand/delite-logo-blue.png`).
This covers the black 3D landing page and the light storefront pages. Orange that is not a button (small marks,
discount badges, icons, text) was left as it was.

## Why

The owner said orange does not suit the Delite brand and asked for the buttons to match the logo. The logo blue is a
very dark blue, so there was a concern it might look weak on the black sections; the result was checked on the real
page and alternatives are recorded below in case it is wanted brighter.

## Scope

Included:

- Landing page (`/`) and the 3D explorer (`/product`), which share the landing CSS: the solid `.btn--solid` button
  (hero, finder, carpets, GPS banner, services, call button, explorer dock), the finder's big "Show all … accessories"
  button, the top-bar search button, the newsletter button, and the hover fill of the round add-to-cart buttons and
  category icons.
- The footer call-to-action panel, which was a full orange block holding the buttons.
- Storefront pages: the `.btn-primary` button (sign in / sign up / reset password, contact, about, cart, checkout).

Not included (still orange, on purpose — they are not buttons):

- Small eyebrow squares, the cart-count badge, the active-page marks in the menu, the icons in the services card, the
  discount (`-x%`) badges and the liked heart on the landing page.
- Orange text and icons on the storefront (`text-accent`: eyebrow labels, trust-strip icons, "Auto" in the text logo,
  founder numbers). The storefront's `accent` colour is also used for error text (`text-accent-700`), so it was not
  changed globally.

## Implementation notes

- File: `src/landing/styles.css` — new tokens `--btn` (`#090f7e`), `--btn-hover` (`#1423a8`, lighter on hover so it
  still shows on black) and `--btn-glow` (a soft light-blue shadow, because a dark-blue shadow cannot be seen on
  black). `.btn--solid`, `.finder .btn--solid` (the orange gradient became flat logo blue plus the glow), the category
  icon hover and the pin add-to-cart hover use them. `--accent` (orange) is unchanged and still used by the non-button
  marks listed above.
- File: `src/landing/shop.css` — add-to-cart hover, footer CTA panel and newsletter button use `--btn`.
- File: `src/landing/navpages.css` — the top-bar search button uses `--btn`.
- File: `src/index.css` — `.btn-primary` uses `#090f7e` with darker hover (`#070b63`) and pressed (`#05094f`) steps.
  Plain colour values are used on purpose instead of a new `tailwind.config.js` colour: a dev server that is already
  running keeps its old Tailwind config in memory and fails every page with "The `bg-delite` class does not exist"
  until it is restarted (this happened while building the change).
- `tailwind.config.js` is unchanged.

## Testing / verification

- Looked at the real landing page in a headless browser (before and after): the finder button, the GPS "View product"
  button and the footer panel are clearly visible on black in the logo blue; the finder button brightens on hover.
- Scanned every button and link on `/`, `/store`, `/shop`, `/deals`, `/cars`, `/cart`, `/login`, `/signup`,
  `/forgot-password`, `/contact`, `/about`, `/brands`, `/product` for an orange background (colour or gradient): none
  left. `/login`, `/signup`, `/forgot-password`, `/contact`, `/about` show the logo blue `rgb(9, 15, 126)`.
- Compiled the stylesheet with a fresh Tailwind run to confirm `.btn-primary` builds.
- Not done: the cart/checkout button only shows when the cart has items (checked in the CSS only); the Playwright
  visual baselines (`npm run test:visual`) were not run — pages with a `.btn-primary` will differ and need
  `npm run test:visual:update` after the new colour is approved.

## Known issues / follow-ups

- On the black sections the logo blue is a deep navy; the button edge is weak against black (contrast about 1.3:1),
  though white text on it reads well (about 15:1). If more pop is wanted, the options are (change `--btn`,
  `--btn-hover`, `--btn-glow` in `src/landing/styles.css`):

  | Option | Colour | Note |
  |--------|--------|------|
  | Logo blue (current) | `#090f7e` | exact logo colour |
  | Logo blue + light edge | `#090f7e` with a `1px` `#6b7bff` border | same colour, button shape shows on black |
  | Royal blue | `#1d3fd1` | already the site's `brand-500`; about 2.5:1 on black |
  | Electric blue | `#3355ff` | strongest pop on black (about 3.6:1) |
  | Blue gradient | `#3d5afe` to `#090f7e` | keeps the glossy look the orange gradient had |
  | White button, blue text | `#ffffff` / `#090f7e` | black sections only; blue stays on light sections |

- Whether the remaining orange marks should also become blue is undecided.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-12 | Claude | Initial version: buttons on the landing page and the storefront changed from orange to the logo blue `#090f7e`. |
