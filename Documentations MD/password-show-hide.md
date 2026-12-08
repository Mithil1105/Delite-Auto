# Show / hide eye on password boxes

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Persistent show / hide password button |
| File           | `Documentations MD/password-show-hide.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | Local only; website not published |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Dealer and admin password boxes have an eye button that is always visible and switches between
hidden and readable text.

## Why

Owner request (2026-12-08). The only eye was the browser's own (Edge), which disappears after
leaving the box, and some browsers have none.

## Scope

Included: dealer sign-in, dealer set / change / reset password, admin sign-in, and
`/reset-password` (used by admins after "Forgot password?", and by website customers).

Not included: website customer sign-in and sign-up.

## Implementation notes

- `src/components/ui/PasswordInput.tsx` — a normal input plus the eye button. Edge's built-in
  reveal button is hidden so there are not two. Each box has its own eye.

## Interfaces / data

None.

## Dependencies

None.

## Testing / verification

- `tsc -b` and `npm run build` pass; front-end tests pass apart from the 3 known
  `odooCheckoutHandoff.test.ts` failures.
- Checked in the browser on dealer and admin sign-in with made-up text: eye stays after leaving
  the box and reveals the text.
- Not checked: in Edge itself.

## Known issues / follow-ups

- None.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
