# Written Delite logo loader

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Written Delite logo loading animation |
| File           | `Documentations MD/delite-writing-loader.md` |
| Branch         | jay/feature/loader-animation |
| Owner          | Jay |
| Status         | Done (branch only, not merged or deployed) |
| Created        | 2026-12-10 |
| Last updated   | 2026-12-10 |

## Summary

Every loading indicator in the storefront, admin panel and dealer portal is now one animation: the
word "Delite" being written, made from a video Jay supplied.

## Why

Jay asked for this exact animation everywhere, replacing the red ring with a "D".

## Scope

Included: the pre-JavaScript screen, splash screens, page/section loaders, in-button spinners, busy
labels ("Saving…", "Publishing…" and similar), the top-of-window indicator, the dealer route
indicator and product-image placeholders. Not included: no change to what loads or when.

## Implementation notes

- `public/images/brand/delite-loader.webp`: transparent animated WebP (330x135, about 260 KB), built
  from the supplied MP4. White paper removed; the tip of the D's cross stroke that stuck out past the
  bowl was erased from the frames. Plays the writing, then the finished logo with its shine.
- `public/images/brand/delite-loader-still.png`: finished logo, used when reduced motion is requested.
- `src/components/ui/Loader.tsx`: `LoaderMark` (the image), `InlineLoader` (button size), `LoaderChip`
  (top tag, replaces the sliding bar), used by `Loader`, `PageLoader`, `SplashLoader`.
- `src/dealer/ui.tsx` `Spinner` is now `InlineLoader`. `src/dealer/DealerShell.tsx` route bar uses `LoaderChip`.
- `src/index.css`: old ring/bar styles removed. On filled buttons the inline logo is drawn white.
- `index.html`, `dealer.html`: same image before JavaScript loads, preloaded.
- An image was chosen over `<video>`: no autoplay rules, transparent background, any size.

## Interfaces / data

New exports `InlineLoader`, `LoaderChip`. `--loader-color` removed.

## Dependencies

None.

## Testing / verification

`npx tsc -b` passes; `npm run build` passes; vitest 531 passed, 1 skipped, 3 failed
(`odooCheckoutHandoff.test.ts`, failing before this change). Loader sizes and buttons viewed on a
temporary page in the browser. Signed-in admin and dealer screens not viewed.

## Known issues / follow-ups

- The file is about 260 KB; on a slow first visit the loading screen can be blank briefly.
- The browser shares one animation clock per image, so a loader may start part-way through the word.
- Very short waits show only part of the writing.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-10 | Claude | Initial version |
