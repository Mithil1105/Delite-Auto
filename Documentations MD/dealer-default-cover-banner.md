# Dealer default cover: the website's hero banner

## Metadata

| Field          | Value                                                  |
|----------------|--------------------------------------------------------|
| Feature name   | Dealer default cover banner                            |
| File           | `Documentations MD/dealer-default-cover-banner.md`     |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` |
| Owner          | Jay                                                    |
| Status         | Done (local only; not committed or published)          |
| Created        | 2026-12-08                                             |
| Last updated   | 2026-12-08                                             |

## Summary

A dealer with no cover image of their own now sees the main website's hero banner ("Delitefied") at
the top of their dashboard, in place of the plain colour gradient.

## Why

Requested by Jay: the default banner should be the hero of https://www.deliteauto.com/ and it must be
responsive.

## Scope

Included: dealer dashboard; Admin → dealer → Branding (the "Cover image" thumbnail and the
desktop/mobile preview).

Not included: a dealer's own uploaded cover (unchanged, text still sits over it); the signed-out dealer
landing page (it already used this artwork); "Preview as dealer", which has no banner.

## Implementation notes

- File: `src/dealer/WebsiteCover.tsx` — new. `useWebsiteHero()` returns the picture the website shows:
  the one uploaded under Admin → Website → Hero banner if there is one, otherwise the built-in art.
  `WebsiteCover` draws it.
- It is a slim cover, 240 px high at most (about half that on a phone), not the full website hero.
  It shows the band of the picture from the headline down to the tagline. On screens wider than the
  picture, its own left and right edges (sky, hills, water) are mirrored and stretched to the ends.
- There is no button on the banner; "Browse your catalogue" is directly below it.
- The welcome heading, tagline and message sit **below** the default banner, because the picture has
  its own wording.
- File: `src/dealer/pages/Dashboard.tsx` — default banner when there is no cover.
- File: `src/admin/pages/dealers/DealerTabs.tsx` (`DealerBranding`) — same in the preview, and help text.
- File: `src/admin/components/AdminMediaPicker.tsx` — `AdminMediaField` can show a default picture.

## Interfaces / data

- `AdminMediaField` new optional props: `fallbackSrc`, `fallbackNote`.
- No database or Edge Function change. "Default" means `cover_path` is empty; pressing Remove on a
  custom cover returns to the website banner.

## Dependencies

Reads the published homepage content (`useHomepageCms`) and the existing file
`public/images/hero/delitefied-suv-golden-hour-cropped.webp`.

## Testing / verification

- `npx tsc -b`, `npm run build`, and 172 dealer tests passed.
- The banner with the website's current uploaded hero was checked at 1583 and 375 px, and at the admin
  preview width (600 px): 240 px high or less, headline, car and tagline visible, no sideways scrolling.
- The built-in art (used only if the website has no uploaded hero) was not viewed in the banner.

## Known issues / follow-ups

- The shown band is set for the current artwork. A new website upload with wording nearer the top or
  bottom would be trimmed on the dealer dashboard (`UPLOAD_BAND` in `WebsiteCover.tsx`).
- On phones the tagline in the picture is very small.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Fixed blurred side strips: banner now fills the full width |
| 2026-12-08 | Claude | Made the default banner a slim 240 px cover; removed its Shop now button |
