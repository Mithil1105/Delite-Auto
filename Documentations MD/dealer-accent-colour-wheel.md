# Colour wheel for the dealer accent colour

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Dealer accent colour wheel |
| File           | `Documentations MD/dealer-accent-colour-wheel.md` |
| Branch         | main |
| Owner          | Jay |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Admin → dealer → Branding now picks the accent colour on a colour wheel instead of eight fixed
swatches.

## Why

Owner request (2026-12-08): remove the palette and add a colour wheel with all configurations.

## Scope

Included: wheel, brightness slider, hex, RGB and hue/saturation/brightness fields, screen
eyedropper (browsers that support it), default button, readability note for white text.
Not included: transparency; other colour fields elsewhere in admin.

## Implementation notes

- File: `src/admin/components/ColorWheel.tsx` — the control; keyboard arrows move hue and
  saturation.
- File: `src/admin/components/colorMath.ts` — conversions.
- File: `src/admin/pages/dealers/DealerTabs.tsx` — `PALETTE` removed.
- The readability note warns below a 4.5:1 contrast with white but does not block saving.

## Interfaces / data

Unchanged: the saved value is still `#RRGGBB`.

## Dependencies

N/A.

## Testing / verification

`colorMath.test.ts`; `tsc -b` passes; `vitest run src/admin`: 44 pass. The component was viewed
and clicked on a temporary local page. Not verified: inside the signed-in Branding tab, or save.

## Known issues / follow-ups

N/A.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Fixed the page below jumping while dragging: the readability note was one or two lines depending on the colour; it now always takes two. Measured on a temporary page across five colours. |
