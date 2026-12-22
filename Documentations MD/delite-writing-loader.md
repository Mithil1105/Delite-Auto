# Written Delite logo loader

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Written Delite logo loading animation |
| File           | `Documentations MD/delite-writing-loader.md` |
| Branch         | jay/feature/loader-animation |
| Owner          | Jay |
| Status         | Done; merged to main 2026-12-22 |
| Created        | 2026-12-10 |
| Last updated   | 2026-12-22 |

## Summary

Waiting screens in the storefront, admin panel and dealer portal show one animation: the word "Delite"
being written, made from a video Jay supplied. It is used only while a whole page or portal loads;
cards, tables and dialogs show the text "Loading…".

## Why

Jay asked for this exact animation everywhere, replacing the red ring with a "D".

## Scope

Included: the pre-JavaScript screen, splash screens and page loaders. Removed after feedback
that the site looked glitchy: the top-of-window bar/tag, the dealer route indicator, and the logo in
buttons, busy labels and image placeholders (those are as before; buttons keep a small ring).

## Implementation notes

- `public/images/brand/delite-loader.webp`: transparent animated WebP (330x135, about 260 KB), built
  from the supplied MP4. White paper removed; the tip of the D's cross stroke that stuck out past the
  bowl was erased from the frames. Plays the writing, then the finished logo with its shine.
- `public/images/brand/delite-loader-still.png`: finished logo, used when reduced motion is requested.
- `src/components/ui/Loader.tsx`: `LoaderMark` (the image), `Loader`, `PageLoader`, `SplashLoader`.
  `Loader` is plain text. `PageLoader` waits 300 ms (`LOADER_DELAY_MS`) and only the first on screen is
  visible. A splash screen always takes priority.
- `src/App.tsx`, `src/dealer/DealerApp.tsx`, `src/dealer/DealerShell.tsx`: top bar and route bar removed.
- `src/dealer/ui.tsx` `Spinner`: small `.loader-ring` in the button's text colour.
- `index.html`, `dealer.html`: same image before JavaScript loads, preloaded.
- An image was chosen over `<video>`: no autoplay rules, transparent background, any size.

## Interfaces / data

New export `LOADER_DELAY_MS`. `TopProgressBar` and `--loader-color` removed.

## Dependencies

None.

## Testing / verification

`npx tsc -b` passes; `npm run build` passes; vitest 531 passed, 1 skipped, 3 failed
(`odooCheckoutHandoff.test.ts`, failing before this change). Three loaders plus a button viewed on a
temporary page: one animation showed. Signed-in admin and dealer screens not viewed.

## Known issues / follow-ups

- The file is about 260 KB; on a slow first visit the loading screen can be blank briefly.
- The browser shares one animation clock per image, so a loader may start part-way through the word.
- Very short waits show only part of the writing.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-10 | Claude | Initial version |
| 2026-12-10 | Claude | One loader at a time after a 300 ms wait; removed the top tag, route bar and the logo in buttons, labels and image placeholders. |
| 2026-12-10 | Claude | Cards, tables and dialogs show plain "Loading…" text; the animation is for whole pages only. |
| 2026-12-22 | Claude | Merged to `main` with the rest of Jay's branches (loader, dealer portal, speed and caching); status updated. |
