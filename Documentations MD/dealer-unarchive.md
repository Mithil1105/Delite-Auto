# Unarchive a dealer

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Unarchive a dealer                       |
| File           | `Documentations MD/dealer-unarchive.md`  |
| Branch         | jay/features/dealer-unarchive            |
| Owner          | Jay                                      |
| Status         | Done; merged to main         |
| Created        | 2026-12-23                               |
| Last updated   | 2026-12-23                               |

## Summary

Archiving a dealer can now be undone from the dealer's Access tab. While archived, that tab is greyed out and nothing on it works.

## Why

Jay: archive should be reversible, and Suspend is already there for blocking a dealer. Before, an archived dealer could never come back.

## Scope

Included: Unarchive button, locked Access tab, server rules, activity log line, reworded archive confirmations.

Not included: no database change. Other dealer tabs behave as before. The dealer portal has no change.

## Implementation notes

- File: `supabase/functions/_shared/dealer/engine.ts` — `dealers.setStatus` accepts `active` for an archived dealer and returns it to `active` (someone had signed in), `invited` (logins exist) or `draft` (none). `setUserName`, `setUserStatus`, `sendReset` and `revokeSessions` now refuse an archived dealer (invite, add, edit and WhatsApp link already did).
- File: `src/admin/pages/dealers/DealerTabs.tsx` — `DealerAccess` shows the banner and button, and wraps the tab in a disabled `fieldset`.
- Files: `DealerDetail.tsx`, `DealersList.tsx`, `activityText.ts` — wording.

## Interfaces / data

`dealers.setStatus` with `status: "active"` now also unarchives. New activity event `dealer.unarchived`.

## Dependencies

The `admin-dealers` Edge Function must be deployed.

## Testing / verification

Server test "an archived dealer is locked until it is unarchived"; `npx tsc -b` and `npx vitest run`. The screen was not tried in a browser: admin needs a sign-in.

## Known issues / follow-ups

Everyone must sign in again after unarchiving, because archiving ended their sessions.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-23 | Claude | Initial version. |
| 2026-12-23 | Claude | Merged to main. The admin-dealers function still has to be deployed. |
| 2026-12-23 | Claude | admin-dealers function deployed to delite-auto (version 48). |
| 2026-12-23 | Claude | Test now covers every Access action being refused by the server; removed the duplicate back arrow on a dealer's pages (local only). |
