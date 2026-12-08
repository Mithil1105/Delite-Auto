# Dealers page: portal rollout dropdown and search fix

## Metadata

| Field          | Value                                                    |
|----------------|----------------------------------------------------------|
| Feature name   | Dealers page: portal rollout dropdown and search fix     |
| File           | `Documentations MD/dealer-portal-rollout-and-search.md`  |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` |
| Owner          | Jay                                                      |
| Status         | Done (server live; browser click-through pending)        |
| Created        | 2026-12-08                                               |
| Last updated   | 2026-12-08                                               |

## Summary

Fixes two bugs on admin → Dealers: the "Portal rollout" dropdown could not be saved, and search
returned dealers that visibly did not match the typed text.

## Why

- The rollout mode lives in `private.app_config`. The REST API does not expose the `private` schema,
  so saving always failed ("Something went wrong") and reading always fell back to `pilot`. The
  "Off" kill switch therefore never worked.
- Search also matched the legal name, which the list does not show (searching "Jay" returned "PR",
  whose legal name is "Jay").
- The error notice never cleared, so it looked like a search error too.

## Scope

- Included: rollout read/save, search matching rules, clearing stale notices.
- Not included: changes to the list columns, ranking of results, or other pages' search.

## Implementation notes

- File: `supabase/migrations/20261208090000_dealer_portal_mode_functions.sql` — service-role-only
  `dealer_portal_mode()` and `set_dealer_portal_mode(text)`.
- File: `supabase/functions/_shared/dealer/supabaseRepo.ts` — uses those functions; a failed read
  now throws instead of defaulting to `pilot`. Search matches display name, dealer code, contact
  email and dealer login emails; every typed word must match; case-insensitive.
- File: `supabase/functions/_shared/dealer/memory.ts` — same search rules for tests.
- File: `src/admin/pages/dealers/DealersList.tsx` — notices clear when search, filter or sort change.
- Legal name is deliberately no longer searchable.

## Interfaces / data

Two new database functions (above). No API request or response changes.

## Dependencies

N/A

## Testing / verification

- Dealer test suite: 137 passed, including a new search test. `tsc -b` and `typecheck:server` clean.
- Live database: `anon` and `authenticated` cannot execute the setter, `service_role` can; set and
  read as `service_role` succeeded inside a rolled-back transaction (stored value stays `pilot`).
- `admin-dealers` and `dealer-portal` redeployed.
- Not done: clicking through the live page (needs an admin sign-in).

## Known issues / follow-ups

- Typing in search works against the live server already; the notice-clearing change is frontend
  only and reaches the public site with the next website publish.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | The rollout dropdown was then removed altogether (dealer-pilot-removal-and-default-support.md); the search part still applies. |
