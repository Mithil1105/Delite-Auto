# Delite "D" badge on the 3D car

## Metadata

| Field          | Value                                        |
|----------------|----------------------------------------------|
| Feature name   | Delite "D" badge on the 3D car               |
| File           | `Documentations MD/landing-3d-delite-badge.md` |
| Branch         | preet/features/3d                            |
| Owner          | Preet                                        |
| Status         | Done (not deployed)                             |
| Created        | 2026-12-14                                   |
| Last updated   | 2026-12-14                                   |

## Summary

The 3D Innova now carries the Delite chrome "D": on the steering wheel in place of the maker's logo, and in the blank
oval on the front grille. It shows on the landing page and in the 3D explorer (`/product`).

## Why

Requested by Preet, with screenshots of the wheel and the grille: use the Delite "D" picture from the Downloads folder
(`3d-D.png`) on the 3D model, at the same size as the logo it replaces on the wheel.

## Scope

Included: steering wheel badge, front grille badge, and the hub cover fix below.

Not included: the four wheel hub caps still show the Toyota logo, and the blank oval on the tailgate is still blank.
The model files in Supabase are unchanged; everything is done in code after the model loads.

## Implementation notes

- File: `public/images/brand/delite-badge.webp` — the logo picture, trimmed to the letter (768×725, 88 KB).
- File: `src/landing/data/badgeShape.js` — outline and three holes of the letter, traced from the picture.
- File: `src/landing/three/badge.js` — `removeMakerLogo()` and `addBadges()`.
  - The badge is a solid: the outline is extruded with a small bevel, the picture is its face, the sides are chrome.
  - The old logo's triangles are collapsed, not deleted, because the X-ray data identifies triangles by position in
    the index.
  - Behind the old logo the hub cover has an oval hole. It is closed with a slightly domed piece in the same leather.
  - The hub cover is modelled inside out (a self-contained piece of 1,003 triangles in both models). The landing page
    draws front faces only, so before this change the cover was never drawn there and you saw the black parts behind
    it. It is now turned the right way out, which also brings back the "SRS AIRBAG" lettering. The test is the hole's
    edge normals pointing away from the driver, so a corrected model is left alone.
- File: `src/landing/config.js` — `BADGE`: positions, sizes, which triangles to remove, the hole's edge.
- Files: `src/landing/three/CarModel.jsx`, `src/landing/product/ProductScene.jsx` — call the two functions after the
  number plates are added.

## Interfaces / data

`BADGE` in `config.js`. All coordinates are mesh coordinates (+Y is the front of the car, -Z is up). Wheel letter
height 0.044 (44 mm; the original logo is about 63 × 38 mm, so this matches its area rather than one side). Front
letter height 0.1 (100 mm, inside an oval of about 16 × 11 cm).

## Dependencies

No new packages or environment variables. The coordinates belong to the current `delite.glb` and `innova-parts.glb`.
If either model is replaced, `BADGE` must be updated; a missing node or hole logs a `[badge]` console warning.

## Testing / verification

- Browser (Chrome, dev server): front view and interior on the landing page at 1440×900, close-ups at 3×, interior at
  390×844 and 820×1180; explorer front, rear and side with X-ray off; before and after renders of the hub head-on.
- The X-ray top view shows no badge left behind.
- No console errors or `[badge]` / `[xray]` warnings.
- `npx vitest run` (415 passed, 1 skipped), `npx tsc --noEmit`, `npm run build`.
- Not checked: real phones, Safari, Firefox.

## Known issues / follow-ups

- Wheel hub caps still show the Toyota logo (visible in the hero).
- On the landing interior view a seat covers part of the wheel badge, as it did the original logo.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-14 | Claude | Initial version                          |
