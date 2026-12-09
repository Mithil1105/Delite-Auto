# Dealer access without temporary passwords

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Dealer access by one-time set-password links |
| File           | `Documentations MD/dealer-password-links.md` |
| Branch         | main |
| Owner          | Jay |
| Status         | Server deployed; website changes local only |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-09 |

## Summary

Delite no longer creates or sees any dealer password. Every user sets their own through a
one-time link sent by email or WhatsApp.

## Why

Owner request (2026-12-08): no temporary password or temporary login option, with a proper flow.

## Scope

Included: removal of "Create temporary login" and "New temporary password"; mobile-only users;
the WhatsApp button. Not included: connecting WhatsApp Business (see
`dealer-whatsapp-cta-setup.md`). Accounts that already hold a temporary password can still use it
and are still made to change it.

## Implementation notes

- Flow, user with email: invite email, later **Email** under "Send password link" on their card, or "Forgot your password?".
- Flow, mobile-only user: admin adds the number, then presses **WhatsApp** under "Send password link" on their
  card. The user opens the link, sets a password and signs in with the number.
- Flow, the dealer's first (owner) invite, added 2026-12-09: the Access tab's **Invitation** step has two
  buttons, **Activate & send invite** (email, as before) and **Activate & invite on WhatsApp**. The second
  calls `dealers.invite` with `channel: "whatsapp"`, which runs the same readiness checks, creates the owner's
  login (the dealer's sign-in email, the dealer's mobile number, no password) **without emailing anything**,
  marks the dealer Invited, and returns the owner's user id; the screen then opens the usual "WhatsApp
  invitation preview" for it. Needs a valid mobile number on the dealer (Overview tab); the button is off
  without one. On a user's card the button is **WhatsApp**, under "Send password link". An email that already has an account
  is refused with a pointer to the email invite (that path reuses the account); a mobile number already used
  by another dealer user is refused.
- With WhatsApp Business connected the server sends the message. Without it, the admin gets the
  message with the link and sends it from their own WhatsApp ("Open WhatsApp" or "Copy message").
  This shows the admin the one-time link.
- The link carries only the token hash, exchanged by script on the reset page, so a chat app's
  link preview cannot use it up.
- File: `supabase/functions/_shared/dealer/engine.ts` — `dealers.createTemporaryLogin` removed;
  mobile users get a login with no password; also fixed an undefined `notifier` in
  `dealers.whatsappAccessLink` that made every send fail.
- Files: `deps.ts`, `ports.ts`, `memory.ts`, `DealerTabs.tsx`, `adminDealerApi.ts`,
  `src/dealer/pages/public.tsx`.

## Interfaces / data

- Removed action: `dealers.createTemporaryLogin`.
- `dealers.addUser` and `dealers.sendReset` no longer return `temporaryPassword`; `sendReset`
  refuses a user without an email.
- `dealers.whatsappAccessLink` returns `{ sent: true }`, or `{ sent: false, message }`.

## Dependencies

`DEALER_PORTAL_URL` (set). The published website must include the `token_hash` handling in
`src/dealer/DealerAuth.tsx`.

## Testing / verification

`engine.mobile.test.ts` covers both send modes and that the link is never audited. `tsc -b`
passes; 338 tests pass, 3 older checkout handoff tests fail. `admin-dealers` deployed.
Not verified: a real link opened on a phone.

## Known issues / follow-ups

- Until the website is published, links open a page that cannot read them.
- The older published admin site still shows the removed buttons, which now fail.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-09 | Claude | Every WhatsApp button (invite step, user cards, preview window) is now the same green (`btnWhatsApp` / `btnWhatsAppSmall` in `dealerAdminUi.tsx`), so they stand out from the other buttons; faded when switched off. Front end only. |
| 2026-12-09 | Claude | The dealer's first invite can go on WhatsApp too: new `channel: "whatsapp"` on `dealers.invite` and an "Activate & invite on WhatsApp" button on the Access tab (before, WhatsApp only existed on a user's card after an email invite had created the user). 6 server and 4 screen tests; `admin-dealers` deployed. |
| 2026-12-08 | Claude | Updated the dealer FAQ and Account page wording: no buyer roles, password links by email or WhatsApp. Local only. |
| 2026-12-08 | Claude | Two logins could be messaged on one number (the owner borrowed the contact number), each link resetting a different account. The borrowed number is now refused and hidden once another login has it; the greeting uses the contact name whenever the number is the contact number. `admin-dealers` deployed. |
| 2026-12-09 | Claude | User cards: the buttons were renamed. A "Send password link" row holds **WhatsApp** and **Email** (before: "WhatsApp invite/reset" and "Email reset link"); Edit details and Disable user sit on a second row, Disable as quiet red text. Wording and layout only. |
