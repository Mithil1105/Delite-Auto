# Live updates of admin changes in the dealer portal

## Metadata

| Field          | Value                                              |
|----------------|----------------------------------------------------|
| Feature name   | Live updates of admin changes in the dealer portal |
| File           | `Documentations MD/dealer-live-catalog-updates.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` |
| Owner          | Claude                                             |
| Status         | Done (server deployed; website not published)      |
| Created        | 2026-12-08                                         |
| Last updated   | 2026-12-08                                         |

## Summary

An open dealer portal now refreshes by itself when an admin changes something the dealer can see:
products, visibility, MOQ, pack size, published prices, offers, branding, terms or account status.

## Why

MOQ and pack edits are saved at once, but the dealer only saw them after reloading the page.

## Scope

Included: a signal from `admin-dealers` and an in-place refetch in the dealer portal; a fix for live
updates stopping after leaving the Orders or Support page (or, in admin, a dealer list/tab).
Not included: price drafts (not visible to dealers until published), changes made directly in Odoo,
and a scheduled price reaching its start or end date.

## Implementation notes

- File: `supabase/functions/_shared/dealer/engine.ts` — after a successful action listed in
  `CHANGES_DEALER_VIEW`, `callAdmin` publishes `portal_updated` on `dealer-orders:{dealerId}`.
- File: `src/dealer/lib/realtime.ts` — each topic is joined once and shared. supabase-js returns the
  same channel object for a topic, so one screen removing it silenced every other listener.
  New hook `useDealerPortalRealtime`.
- File: `src/dealer/lib/transport.ts` — `dataChanged()` empties the read cache and tells open screens.
- File: `src/dealer/ui.tsx` — `useApi` then refetches without a loader. A network failure keeps the
  screen; another error (product removed) replaces it.
- File: `src/dealer/DealerShell.tsx` — also refreshes header, branding, offers, stats and cart count;
  a suspended dealer sees the blocked screen.
- File: `src/dealer/pages/ProductDetail.tsx` — quantity resets when MOQ or pack size changes.
- File: `src/dealer/pages/Account.tsx` — a refresh does not overwrite what is being typed.

## Interfaces / data

Broadcast event `portal_updated`, empty payload, on the existing private channel. No migration.

## Dependencies

Existing Realtime policies on `realtime.messages` (checked present on the live database).

## Testing / verification

- 279 tests, type check and build pass. New: `src/dealer/lib/realtime.test.tsx` and one case in
  `engine.e2e.test.ts`.
- `admin-dealers` deployed 2026-12-08.
- Not exercised: a signed-in admin and dealer side by side.

## Known issues / follow-ups

- MOQ, pack size and visibility apply immediately; only prices wait for Publish.
- The published website needs publishing before real dealers get this.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
