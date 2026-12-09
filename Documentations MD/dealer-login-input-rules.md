# Dealer sign-in: each choice accepts only its own kind of value

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Mobile / Email choice on the dealer sign-in page |
| File           | `Documentations MD/dealer-login-input-rules.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done (front end only); not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

With "Mobile number" chosen, the box takes only a phone number; with "Email" chosen it takes only an email.
Before, the browser could fill an email into the mobile box (and the reverse) and it was sent anyway.

## Scope

- Mobile box: letters and "@" cannot be typed or pasted (only digits, spaces, "+", "(", ")", "-"). The browser
  no longer autofills it as the saved username (`autoComplete="tel"`).
- On Sign in, a value of the wrong kind shows a message under the box and nothing is sent. Typing or switching
  choice clears the message.
- Accepted mobile forms are the same as the server's: `98765 43210`, `09876543210`, `+91 98765-43210`, or `+`
  plus another country's number.
- The server still checks everything; this only stops mistakes earlier.

## Implementation notes

`src/dealer/lib/loginInput.ts` (rules) and `Login` in `src/dealer/pages/public.tsx`.

## Testing / verification

`src/dealer/pages/LoginInput.test.tsx` (5 tests). Checked in a real browser: an email typed into the mobile box
leaves it empty.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Mobile and Email choices each accept only their own kind of value; wrong value is stopped with a message. |
