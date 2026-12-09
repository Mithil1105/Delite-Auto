# Dealer support requests

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Support form on the dealer portal and a support inbox in admin |
| File           | `Documentations MD/dealer-support-requests.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | Server live (2026-12-08); website not published |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Dealers raise a problem on their Support page with a type, priority and description. Delite sees
all requests under Admin → Dealers → Support requests, replies and sets a status, and the dealer
sees the answer.

## Why

Owner request (2026-12-08): a support form with details of the problem and its priority.

## Scope

Included: form, dealer's request history, admin inbox, status and reply, red badges, emails.

Not included: attachments or photos, a message thread (one editable reply per request), and
assigning a request to a staff member.

## Implementation notes

- Priority: low, normal, high, urgent. Status: Received, In progress, Resolved.
- Problem types: order, delivery, damaged/wrong product, pricing, payment/invoice, account, other.
- Admin list is sorted by priority, then newest; the default filter hides resolved requests.
- Every user of a dealer sees that dealer's requests; no dealer can see another's.
- At most 20 unresolved requests per dealer.
- New admin capability `support.manage`: owner, admin, dealer_manager (granted dealers only) and
  support.
- New request email goes to the dealer's own support email, otherwise
  `CONTACT_NOTIFICATION_EMAIL`. A reply or resolution emails the person who raised it (or the
  dealer's contact email for mobile-only users).
- Live refresh uses the existing broadcast channels; `support_updated` was added on the dealer
  channel.
- Files: `supabase/functions/_shared/dealer/` (`engine.ts`, `types.ts`, `ports.ts`, `memory.ts`,
  `supabaseRepo.ts`, `deps.ts`); `src/dealer/pages/Support.tsx` (moved out of `Account.tsx`);
  `src/dealer/lib/support.ts`; `src/admin/pages/dealers/SupportRequests.tsx`;
  `AdminTabs.tsx`, `AdminSidebar.tsx`, `adminAuth.ts`, `App.tsx`.

## Interfaces / data

- Migration `20261208110000_dealer_support_requests.sql`: table `dealer_support_requests`
  (service role only).
- `dealer-portal`: `support.list`, `support.create`.
- `admin-dealers`: `support.list`, `support.update`, `support.openCount`.

## Dependencies

Go-live: the migration (and [the mobile one](dealer-multi-user-mobile.md)) is applied and
`admin-dealers` and `dealer-portal` are deployed (2026-12-08). The website is still to be
published; localhost already uses the live functions.

`CONTACT_NOTIFICATION_EMAIL` was not set on the live project on 2026-12-08. Setting it also turns
on the website contact-form notification.

## Testing / verification

- `engine.support.test.ts` (2 tests) and the cross-dealer matrix in `engine.idor.test.ts`.
- Dealer, admin and dealer-manager checks: 177 tests, type checks and build pass.
- Screens viewed with sample data on a temporary page (since removed).
- Live check after deploy: table present with row level security and no public grants; calls
  without sign-in are refused (401).
- Not verified: submitting and answering a real request while signed in, and email delivery.

## Known issues / follow-ups

- Website not published yet.
- Until `CONTACT_NOTIFICATION_EMAIL` is set, a new request sends no email unless the dealer has
  its own support email.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Deployed `admin-dealers` and `dealer-portal` with migrations 20261208100000 and 20261208110000. Support table and `support.*` actions are live. Supersedes the "not applied / not deployed" notes above; website not published. |
| 2026-12-08 | Claude | Redesigned the priority buttons: icon cards with a colour per priority and a tick on the chosen one. |
| 2026-12-09 | Claude | Choosing the Urgent priority now shows a red "call us now" card with the number and hides the form; "Send a written request instead" switches to High. Screen only. |
