# Mobile layout: website, dealer portal and admin panel

## Metadata

| Field        | Value |
|--------------|-------|
| Feature name | Every page fits and works on a phone |
| File         | `Documentations MD/mobile-layout.md` |
| Owner        | Jay |
| Status       | Done; merged to main 2026-12-29 |
| Branch       | `jay/features/dealer-admin-latest-updates` |
| Created      | 2026-12-29 |
| Last updated | 2026-12-29 |

## Summary

All pages fit from 360 px wide without scrolling sideways. Wide tables become cards on phones, buttons and fields are
about 40 px tall, and pop-ups stay inside the screen. The desktop layout is kept.

## Why

Jay asked for the whole website to work well on mobile. Several dealer and admin pages were wider than the phone (the
Homepage editor about 1300 px, the dealer Dashboard 985 px).

## Scope

In: `src/pages`, `src/components`, `src/dealer`, `src/admin`. Out: the employee Flutter app.

## Implementation notes

- `src/index.css`: below 768 px every field has 16 px text, because iPhone zooms the page on smaller text. `.tap` gives
  a small text button or icon a larger touch area. It sets `position: relative`, so don't put it on an absolute element.
- `src/admin/components/phone.ts`: shared classes for table to cards, two-column filters and 40 px controls.
- `FilterSheet` in `src/components/listing/ListingKit.tsx`: the filters of Shop and the car pages on a phone.
- `src/components/Layout.tsx`: while something with `data-page-loading` is on the page, the footer waits below the
  screen, so it is never pushed down by arriving content.
- Closed cart and menu drawers have no shadow (it showed on the right edge of every page) and can't be focused.
- `Reveal`: what is on the first screen shows at once; the rest fades in 200 ms.

## Interfaces / data

None.

## Dependencies

None added.

## Testing / verification

Measured for sideways overflow at 360, 390 and 768 px: public pages with real data, dealer portal and admin panel with
sample data. Shop, cart and admin Orders looked at again at 360 px. Not tried on a real phone, or signed in with real data.

## Known issues / follow-ups

- Wide Analytics tables scroll inside their own box.
- The public shipping policy page still shows its "CLIENT POLICY REVIEW REQUIRED" placeholder.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-29 | Claude | First version. |
| 2026-12-29 | Claude | Footer "View All" links, contact icons and social hover are light blue instead of dark blue on black. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
