# Fallback from the 3D pages to the classic home page

> Follows `template.md`.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Automatic fallback from the 3D landing / explorer to the classic home page (`/store`) |
| File           | `Documentations MD/landing-3d-fallback.md` |
| Branch         | `preet/features/3d`                      |
| Owner          | —                                        |
| Status         | Done (verified locally in headless Chromium; not deployed) |
| Created        | 2026-12-12                              |
| Last updated   | 2026-12-14                              |

## Summary

If the 3D car cannot be shown, the visitor is sent automatically to the classic home page, `/store` (the home page
that `main` serves at `/`), and the store keeps working as a plain store: `/` and `/product` go straight to
`/store` for the next 10 minutes and the store does not link to the 3D explorer.

## Why

The user asked: "if the 3D model crashed or failed to load, automatically fall back to the old landing page (the one on
main), and it will not show the 3D explorer page, but its fallback, so it should work correctly." The 3D pages download a
~30 MB model from Supabase Storage and need WebGL; on a bad connection, an old phone or a blocked GPU they used to show
a placeholder car with a badge ("Model failed to load — showing placeholder car") or an error box on `/product`.

## Scope

Included:
- Detection on the 3D landing (`/`) and the 3D explorer (`/product`): model download fails, the download stalls,
  no WebGL / the canvas throws, the WebGL context is lost and does not come back.
- Redirect to `/store` (`location.replace`, so Back does not return to the failing page), and a 10 minute "3D is off"
  hold shared by all tabs.
- The store's header leaves out any link to `/product` while the hold is on.

Not included:
- A tab that the browser kills outright (out of memory) cannot be detected from inside the page, so nothing happens
  for that case (the browser's own reload shows the loader again).
- No message is shown on `/store` about why the visitor landed there.
- No analytics event is sent for a fallback (the landing has no analytics code); the reason is written to the console
  (`[3d] not available (...)`).

## Implementation notes

- File: `src/lib/threeDFallback.ts` (new, plain module with no imports, used by both bundles) — `CLASSIC_HOME = '/store'`;
  one timestamp in `localStorage` (`delite:3d-unavailable`, valid `HOLD_MS` = 10 minutes, so a bad connection does not
  shut 3D out for good; storage errors are ignored); `is3DUnavailable()`, `mark3DUnavailable()`, `clear3DUnavailable()`,
  `is3DPath()`, `redirectIfUnavailable()` and `fallBackToClassicHome(reason)` (marks, then `location.replace('/store')`).
  `?retry3d` on `/` or `/product` clears the hold and tries 3D again (for QA and support).
- File: `src/main.tsx` — before anything renders, `redirectIfUnavailable()` sends `/` and `/product` to `/store` while the hold
  is on, without loading any 3D code or model.
- File: `src/landing/fallback.jsx` (new) — the detectors: `ThreeBoundary` (React error boundary around the canvas: no WebGL,
  renderer or draw errors), `watchContext(canvas, redraw)` (lets the browser restore a lost WebGL context; gives up after
  `CONTEXT_RESTORE_MS` = 4 s while the tab is visible; the clock does not run while the tab is hidden), `stallWatch()`
  (`STALL_MS` = 30 s without a byte of the model while downloading; decoding after the download has no limit) and
  `modelFailed(status)`.
- File: `src/landing/App.jsx` — `ThreeBoundary` around `Scene3D`; an effect calls `fallBackToClassicHome` when the model
  status is `placeholder` / `error` / `empty`. The "placeholder car" badge (`PlaceholderBadge` in `Chrome.jsx`) is gone.
- File: `src/landing/Chrome.jsx` — `Loader` stays on screen after a failure (it only hides once the model is ready), so no
  half-built page is visible while the browser switches to `/store`.
- File: `src/landing/three/CarModel.jsx`, `three/Scene3D.jsx` — stall watch on the download, `watchContext` on the canvas.
- File: `src/landing/product/ProductPage.jsx`, `ProductScene.jsx`, `product.css` — the same for the explorer (boundary, stall watch,
  `watchContext`, fallback when the parts model fails or is missing). Its old "could not be loaded" and "Waiting for the
  separate-parts Innova" boxes and their CSS were removed because they can no longer be reached.
- File: `src/components/Header.tsx` — the store header's menu filters out `/product` while `is3DUnavailable()`.
- `/product/<slug>` (a store product page) is not a 3D address and is never redirected.

## Interfaces / data

- `localStorage['delite:3d-unavailable']` = millisecond timestamp of the last failure.
- URL flag `?retry3d` (on `/` and `/product`).

## Dependencies

None new. Relies on `/store` being routed to `Home` in `src/App.tsx` (it is).

## Testing / verification

- Unit: `src/lib/threeDFallback.test.ts` (6 tests: which addresses count as 3D pages, the 10 minute hold, redirect and
  no-redirect cases including `/store` and `/product/<slug>`, `?retry3d`, fall back + mark, blocked storage).
- Headless Chromium against the dev server (Playwright, script kept in the session scratchpad):
  - model request aborted → landing ended on `/store` after about 8 s (page header and "Shop by Categories" shown, no
    "3D Explorer" text), flag set; afterwards `/` and `/product` reached `/store` in under 100 ms with 0 model requests
    and 0 3D code requests; `/product/some-slug` untouched; `/?retry3d` requested the model again.
  - explorer: `innova-parts.glb` aborted → `/store` after about 3 s, flag set.
  - browser started with WebGL disabled (`--disable-webgl --disable-3d-apis`) → `/store` after about 2 s.
  - WebGL context lost with `WEBGL_lose_context`: never restored → `/store` after about 4 s; restored after 1.2 s → stayed on
    `/`, no flag.
  - model response never answered → `/store` after about 32 s.
- Not tested: real phones/GPUs, a tab killed by the browser, the store header with a CMS menu that links `/product`.

## Known issues / follow-ups

- The 3D landing URL is still `/`, so while the hold is on the store logo (a link to `/`) goes through a redirect to `/store`.
- The hold is 10 minutes for both pages together: if only the explorer's parts file is broken, the landing is also
  paused for those minutes.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-12 | Claude | Initial version: fallback from the 3D landing and explorer to `/store`. |
| 2026-12-14 | Claude | Models are now kept on the device (landing-3d-model-cache.md): a returning visitor does not depend on the download, so a poor connection no longer sends them to `/store`; a failed download is retried once before the fallback. |
