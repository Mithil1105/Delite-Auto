# Minimum order quantity (MOQ) only, with instant checks

> Documents the quantity box in the dealer "Catalogue & Pricing" tab.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | MOQ only |
| File           | `Documentations MD/dealer-moq-only.md` |
| Branch         | main |
| Owner          | Claude |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Admins set only a minimum order quantity per product. The "Pack" (order in multiples of) option is
removed. MOQ is checked while typing; the page's message banner can be closed.

## Why

The user asked for MOQ only, after reporting late and sticky quantity errors.

## Implementation

- `src/admin/pages/dealers/MoqField.tsx`: whole number 1 to 1,00,000; saved on leaving the box or
  Enter, never while invalid. Test: `MoqField.test.ts`.
- `DealerCatalog.tsx`: uses it; `multiple` removed from the CSV template and help; banner has a close
  button and error banners clear on the next change.
- `GridProduct.tsx`: "Pack size" removed from the product dialog.
- Data: the only saved pack size (Testing 2, variant 113, was 10) was set to 1 in production.
- The database column `quantity_multiple` and the cart checks stay; with every value at 1 they have
  no effect. No server deploy needed.

## Testing

`npx tsc -b` passes; tests pass except 3 older checkout handoff tests.

## Risks / limitations

A CSV that still contains a `multiple` column would be accepted by the server.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-08 | Claude | Created as MOQ / pack size validation. |
| 2026-12-08 | Claude | Removed the Pack option; renamed from dealer-moq-pack-validation.md. |
| 2026-12-08 | Claude | Layout: product name on one line (full name in a tooltip if cut); Price history moved under Status; table below 1480px becomes cards; toolbar fits one row with a small "Copy" button last. |
