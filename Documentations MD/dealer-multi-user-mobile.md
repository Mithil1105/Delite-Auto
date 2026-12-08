# Dealer users by email or mobile number

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Several users per dealer, each with an email, a mobile number, or both |
| File           | `Documentations MD/dealer-multi-user-mobile.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | Server live (2026-12-08); website not published |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Admin can add several users to a dealer in one go. Each user has an email, a mobile number, or
both, and signs in to the dealer portal with either one and a password.

## Why

Owner request (2026-12-08): "I want multiple user along with both email or else mobile number."
Some dealer staff have no work email.

## Scope

Included:

- Admin → dealer → Access tab: add several users at once; Email and Mobile columns.
- Dealer sign-in field accepts an email or a mobile number.
- Mobile-only users get a one-time temporary password, shown to the admin.

Not included:

- No SMS or OTP. Nothing is sent to a mobile number.
- A mobile number cannot yet be added to or changed on an existing user.
- The dealer's own "invite a team member" form is still email only.

## Implementation notes

- No SMS provider and no Supabase Auth setting changes. Supabase accounts stay email based.
  A mobile-only user gets a placeholder email `<digits>@mobile.deliteauto.invalid`, which is
  never shown in either portal and never mailed.
- Mobile sign-in is server side: `public.mobileSignIn` in `dealer-portal` looks up the account
  email for the number and signs in with the anon key and the CAPTCHA token. Unknown numbers get
  a dummy attempt and the same generic error, so numbers cannot be probed. The error is
  `FORBIDDEN`, not 401, so the client does not treat it as an expired session.
- Rate limit: 20 attempts per 15 minutes per IP and 10 per number (`rate_limit_hit`, with an
  in-memory fallback).
- Because of the proxy, Supabase Auth sees the function's IP for mobile sign-ins, so the limits
  above are the per-caller protection.
- File: `supabase/functions/_shared/dealer/mobile.ts` — number normalisation (bare Indian numbers
  become `+91…`; other countries need the `+`) and the placeholder email.
- File: `supabase/functions/_shared/dealer/engine.ts` — `dealers.addUser`, `dealers.sendReset`,
  `emailForMobile`.
- Files: `ports.ts`, `memory.ts`, `supabaseRepo.ts`, `deps.ts`, `types.ts` — phone lookup,
  temporary password reissue.
- File: `src/admin/pages/dealers/DealerTabs.tsx` — `UsersPanel` with several rows; failed rows
  stay in the form.
- Files: `src/dealer/DealerAuth.tsx`, `src/dealer/pages/public.tsx`, `Account.tsx` — mobile
  sign-in and display.

## Interfaces / data

- Migration `supabase/migrations/20261208100000_dealer_user_mobile.sql`:
  `dealer_users.phone` (optional, E.164, unique across all dealers).
- `dealers.addUser { id, email?, phone?, role? }` → `{ user, temporaryPassword? }`.
- `dealers.sendReset` → for a mobile-only user `{ sent: false, temporaryPassword }`; their
  sessions are revoked.
- `public.mobileSignIn { phone, password, captchaToken }` → `{ accessToken, refreshToken }`.
- Limit stays at 10 users per dealer.

## Dependencies

Go-live order:

1. Apply the migration.
2. Deploy `admin-dealers` and `dealer-portal` (this also takes
   [pilot removal](dealer-pilot-removal-and-default-support.md) live).
3. Publish the website.

Steps 1 and 2 are done (2026-12-08). Step 3 is still to do; localhost already uses the live
functions.

## Testing / verification

- `engine.mobile.test.ts` (4 tests): number formats, email/mobile/both, duplicates and invalid
  input, password reissue and disabled users.
- `npx vitest run supabase/functions/_shared/dealer src/admin/pages/dealers src/dealer` — 148
  passed. `npx tsc -b`, `npm run typecheck:server` and `npm run build` pass.
- Deno-only files (`deps.ts`, `dealer-portal/index.ts`) were syntax checked only.
- Live check after deploy: an unknown mobile number gets the generic "Invalid mobile number or
  password" (403).
- Not verified: a successful live sign-in with a mobile number, and the new screens in a browser
  while signed in.

## Known issues / follow-ups

- Temporary passwords are handed over by hand and expire after 72 hours.
- A mobile-only user who forgets the password must ask Delite for a new one.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Deployed `admin-dealers` and `dealer-portal` with migrations 20261208100000 and 20261208110000. `dealer_users.phone` and the new functions are live. Supersedes the "not applied / not deployed" notes above; website not published. |
| 2026-12-08 | Claude | **No dealer roles:** every dealer user has the same access (anyone can edit contact and delivery details); only Delite adds or removes people (`team.invite` / `team.setStatus` removed); Role column and labels removed; a dealer's only enabled user cannot be disabled. `dealer_users.role` stays as an internal marker of the primary login. `role` / `canManage` are still returned for the older published website. **Sign-in screen:** large Mobile number / Email choice, Mobile selected by default. Deployed `admin-dealers` and `dealer-portal` (this deploy also carried the in-progress `dealers.whatsappAccessLink` action from a parallel edit). Website not published. Successful mobile sign-in not yet verified by hand. |
| 2026-12-08 | Claude | Sign-in screen: the Mobile number / Email choice and the fields were too big (owner feedback). Now a compact side-by-side choice with standard-height inputs; Mobile still selected by default. Local only. |
