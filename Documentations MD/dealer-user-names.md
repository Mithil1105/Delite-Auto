# Dealer user names

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | A name for every dealer user, shown in the portal header and admin |
| File           | `Documentations MD/dealer-user-names.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | Database and functions live (2026-12-08); website not published |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

The dealer portal header shows a person's name with initials instead of their mobile number or
email. Names can be set when adding a user, in the admin Edit window, and by the user on the
Account page.

## Why

Owner request (2026-12-08): someone signing in with a mobile number saw `+91…` and a "+" avatar.

## Scope

Included: header, account menu, dealer team list, admin Users table, activity log names.

Not included: the admin support inbox still shows email or mobile number.

## Implementation notes

- Name shown: the saved name; else the dealer's contact person when the login's email or mobile
  is the contact's; else, in the header, the business name.
- `src/dealer/DealerShell.tsx` — header button with initials and name.
- `src/dealer/pages/Account.tsx` — "Your name" box.
- `src/admin/pages/dealers/DealerTabs.tsx` — Name column with "Add name", Name field in "Add
  users" (required) and in the Edit window. Saving only a name does not sign the user out.
- `engine.ts` — `dealerUserName`, `renameUser`.

## Interfaces / data

- Migration `20261208120000_dealer_user_name.sql`: `dealer_users.full_name` (optional,
  1-120 characters). Rollback: `supabase/rollbacks/20261208_dealer_user_name_down.sql`.
- `dealers.setUserName { id, userId, name }` (admin), `account.setName { name }` (own name only).
- `dealers.addUser` accepts `name`; `me`, `me.essential`, `team.list`, `dealers.get` return it.
- Activity event `team.user_renamed`.

## Dependencies

Migration applied and `admin-dealers` + `dealer-portal` deployed on 2026-12-08. That deploy also
included `dealers.editUser` and `dealers.whatsappAccessLink`, written outside this change.

## Testing / verification

- `engine.activity.test.ts` (names), `engine.idor.test.ts` (new actions and the two above).
- Dealer and admin tests: 188 passed; `tsc -b` and `npm run build` pass.
- Header viewed with sample data on a temporary page (since removed).
- Not verified: saving a name while signed in.

## Known issues / follow-ups

- Existing users have no saved name until someone enters one.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
