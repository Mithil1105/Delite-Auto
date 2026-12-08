# Dealer form: guided inputs and pointing at mistakes

> Documents the dealer details form (Add dealer and the dealer Overview tab).

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Dealer form validation and examples |
| File           | `Documentations MD/dealer-form-field-guidance.md` |
| Branch         | main |
| Owner          | Claude |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Each box accepts only what its title asks for and shows a grey "e.g." example. On save, the page
scrolls to the first wrong field, focuses it, highlights every wrong field and explains each one
underneath. The message clears as soon as the value is corrected.

## Why

The user saw only "Phone number must have 7 to 15 digits" at the bottom of a long form and had to
find the field. They then asked for restricted inputs with examples.

## Implementation (`src/admin/pages/dealers/`)

- `inputRules.ts`: character filters (person, place, phone, email, GSTIN, digits, free text).
- `dealerFormChecks.ts`: the server's rules checked in the browser (reuses `optPhone`/`optGstin`),
  plus mapping of server refusals (e.g. portal address taken) to a field.
- `DealerForm.tsx`: highlight, inline message, "Not saved — N fields need attention. Show me",
  native browser popups turned off. Draft autosave skips while a field is wrong.

## Testing

`DealerForm.test.tsx` covers the jump/focus/message and the filters; checked in the preview on a
temporary page (since deleted).

## Risks / limitations

- Existing saved values with disallowed characters stay until that box is edited.
- Only this form; the dealer portal's Account page is unchanged.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-08 | Claude | Created. |
