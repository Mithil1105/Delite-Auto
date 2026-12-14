# 3D pages load from the device after the first visit

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Saved 3D models and no repeat loading screen |
| File           | `Documentations MD/landing-3d-model-cache.md` |
| Branch         | `preet/features/3d`                     |
| Owner          | Preet                                   |
| Status         | Done (verified locally; not deployed) |
| Created        | 2026-12-14                              |
| Last updated   | 2026-12-14                              |

## Summary

The 3D landing page (`/`) and explorer (`/product`) download their model once. After that it is read from the visitor's
device, the loading screen does not appear, the page shows at once and the car fades in.

## Why

Every refresh or page switch showed "Loading model …%". The models are 34 MB (`delite.glb`) and 28 MB
(`innova-parts.glb`), and Supabase Storage serves them `Cache-Control: private, no-cache`.

## Scope

Included: keeping the two models on the device, hiding the loading screen when they are there, fetching the other
page's model ahead, one retry for a failed download, and keeping the published landing text locally.

Not included: making the model files smaller (the first visit still downloads them in full), a service worker or offline
pages, and any change to Supabase or hosting settings.

## Implementation notes

- `src/lib/modelCache.ts` — the files are kept in Cache Storage (`delite-3d-models-v1`).
  - A saved file is used with no request. 8 s later a `HEAD` request compares `Last-Modified`; a replaced file is fetched
    quietly and used from the **next** visit.
  - Only a complete `.glb` is kept (header length must match). A copy that cannot be parsed is dropped and downloaded
    again once.
  - A failed download is tried a second time before the page falls back to `/store`.
  - Blocked or full storage, private windows and plain `http` (a phone opening a LAN address) just download as before.
  - `prefetchModelFile()` fetches the other page's model 3 s after the current one is up, only on a connection that is
    not metered: no data saver, not cellular, not 2G/3G; where the browser does not say, computers only.
- `src/landing/loadGlb.js` — one loader for both pages (bytes from `modelCache`, then `GLTFLoader.parseAsync`).
- Loading screen (`Chrome.jsx` `Loader`): a flag in `localStorage` (`delite:3d-model-saved:<file>`) says before the first
  paint that the model is on the device, so no screen is drawn. If the browser has since removed the file, the screen
  appears when the download starts.
- The 3D layer is invisible until the car is ready, then fades in (`.stage.is-waiting`, `.pp__stage.is-waiting`). The
  drawn stand-in car (`PlaceholderCar.jsx`) is deleted: it was only ever hidden behind the loading screen, and would now
  have shown.
- `src/landing/content.jsx` — the published landing text is kept in `localStorage` (`delite:landing-content`), so later
  visits draw the page without waiting for the server. A newer publish replaces it as soon as it arrives.

## Interfaces / data

`loadPartsModel()` now takes `{ onProgress, onFile, signal }`. No server, database or environment change.

## Dependencies

N/A.

## Testing / verification

- `npx vitest run` — 415 passed, 1 skipped (includes `src/lib/modelCache.test.ts`). `npx tsc --noEmit` and
  `npm run build` passed.
- Chrome, production build (`vite preview`), 1280×720: first visit shows the loading screen; refresh, switching to the
  explorer and back show none and download nothing. Repeat visit: text painted at about 0.5 s, car at about 1.5 s on the
  development computer.
- Dev server: with the model addresses blocked, a repeat visit still loads and does not fall back; a damaged saved file
  is downloaded again.
- Not checked: real phones and tablets, Safari, Firefox.

## Known issues / follow-ups

- The first visit is as long as before. Compressing the models (quantisation / meshopt) would cut the download several
  times, but changes vertex coordinates the dashboard screen and X-ray data rely on, and needs new files in the live
  `models` bucket.
- Safari may remove saved files after a week without a visit; the next visit downloads them again.
- After a model is replaced on the server, a returning visitor sees the old one once.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-14 | Claude | Initial version |
