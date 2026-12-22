# Form error highlight and jump

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Highlight the wrong field and take the person to it |
| File           | `Documentations MD/form-error-highlight.md` |
| Branch         | jay/features/form-error-highlight |
| Owner          | Jay |
| Status         | Done; on its own branch, not yet in main |
| Created        | 2026-12-22 |
| Last updated   | 2026-12-22 |

## Summary

When a form is submitted with a wrong or missing field, the page scrolls to that field, focuses it,
outlines it in red with a tinted background, and shows the message directly under it. The message
disappears as soon as the person edits the field.

## Why

On the dealer Support form, "Subject needs at least 5 characters." appeared beside the Send button,
far from the empty Subject field. Jay asked for a proper highlight and a jump to the field, for
all errors of this kind.

## Scope

Included: every form that checks its own input (dealer Support, Request this product, dealer set /
reset password, customer Sign up, Reset password, Checkout terms box), and every browser-checked
form (required, minimum length, email format) in both the storefront and the dealer portal.
Already did this and unchanged: the admin dealer form (`DealerForm.tsx`).

Not included: errors that come back from the server after sending (for example "Couldn't save"),
which still appear as a message; they do not belong to one field.

## Implementation notes

- `src/lib/fieldProblem.ts`: `showFieldProblem(idOrElement, message)` and `installFieldProblems()`.
  The message is added next to the field as a plain element (under the label for a tick box, under
  the wrapper for the password box). One problem is shown at a time. `installFieldProblems()` listens
  for the browser's `invalid` event, cancels the grey bubble and shows the first wrong field this way.
- `src/index.css`: `[data-problem="true"]` (red border, ring, tint, short shake; no shake when reduced
  motion is on) and `.field-problem-text`.
- `src/main.tsx`, `src/dealer/main.tsx`: call `installFieldProblems()`.
- `Support.tsx`, `RequestNow.tsx`, `dealer/pages/public.tsx`, `Signup.tsx`, `ResetPassword.tsx`,
  `Checkout.tsx` (tick box got `id="checkout-policy"`): call `showFieldProblem` in place of a message
  near the button.

## Interfaces / data

New exports `showFieldProblem`, `clearFieldProblem`, `installFieldProblems`. No server change.

## Dependencies

None.

## Testing / verification

`src/lib/fieldProblem.test.ts` (4 tests). `npx tsc -b` and `npm run build` pass; vitest 536 passed,
3 failed (`odooCheckoutHandoff.test.ts`, failing before). On a temporary page: submitting scrolled
to the field, focused it, outlined it red with the message under it; a native required field behaved
the same. Not checked: the real forms while signed in.

## Known issues / follow-ups

- Native messages are the browser's wording and language ("Please fill out this field.").

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-22 | Claude | Initial version |
