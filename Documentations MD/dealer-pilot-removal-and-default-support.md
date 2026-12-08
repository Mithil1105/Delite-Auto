# Dealer portal: pilot rollout removed, default support contact

## Metadata

| Field          | Value                                                           |
|----------------|-----------------------------------------------------------------|
| Feature name   | Pilot rollout removal and default support contact               |
| File           | `Documentations MD/dealer-pilot-removal-and-default-support.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking`        |
| Owner          | Jay                                                             |
| Status         | Server live (2026-12-08); website not published |
| Created        | 2026-12-08                                                      |
| Last updated   | 2026-12-08 |

## Summary

The dealer portal no longer has a rollout mode or "pilot" dealers: every invited or active dealer
can sign in. The admin dealer form shows the general Delite support contact by default, with an
Edit button to give one dealer their own.

## Why

Requested by Jay: go straight to production without a pilot stage, and stop showing empty support
contact boxes.

## Scope

- Included: removal of the rollout dropdown, the Pilot checkbox and badge, the sign-in gate and the
  `portal.getMode` / `portal.setMode` actions; default support contact in admin and dealer portal.
- Not included: dropping the unused database column and functions (`dealers.is_pilot`,
  `dealer_portal_mode()`, `set_dealer_portal_mode()`); per-dealer address editing.
- There is no longer a switch that closes the whole portal. Suspend dealers individually.

## Implementation notes

- `supabase/functions/_shared/dealer/*` — rollout gate and pilot fields removed.
- `src/admin/pages/dealers/DealersList.tsx` — rollout section removed; "Dealer manager access"
  moved beside "Add dealer".
- `src/admin/pages/dealers/DealerForm.tsx` — support fields are read-only until Edit. A value equal
  to the default is saved as empty, so that dealer keeps following the default.
- `src/dealer/lib/supportContact.ts` — the default is the website footer contact (admin → Header &
  footer, else `src/data/site.ts`).
- `src/dealer/pages/Account.tsx`, `Dashboard.tsx` — use that default; Support also shows the address.

## Interfaces / data

Admin actions `portal.getMode` and `portal.setMode` removed. `isPilot` is no longer sent or accepted.
A custom support phone holds one number (20 characters).

## Dependencies

The sign-in gate lived in the Edge Functions. `admin-dealers` and `dealer-portal` were
redeployed on 2026-12-08, so the live portal no longer restricts sign-in to pilot dealers.

## Testing / verification

- 144 dealer tests pass, including `DealerForm.test.tsx` (default shown, Edit, save, Use default).
- `tsc -b`, `typecheck:server` and `npm run build` pass.
- Not done: viewing the admin pages in a browser (needs an admin sign-in).

## Known issues / follow-ups

- Publish the website: until then the live admin still shows the old rollout controls, and their
  `portal.*` actions no longer exist.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Deployed `admin-dealers` and `dealer-portal` with migrations 20261208100000 and 20261208110000. The new functions are live, so the pilot gate is gone. Supersedes the "not applied / not deployed" notes above; website not published. |
