# Dealer chooser in "Copy from dealer"

> Documents the dialog that copies products and prices from another dealer.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Copy-from dealer chooser |
| File           | `Documentations MD/dealer-copy-chooser.md` |
| Branch         | main |
| Owner          | Claude |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

The plain dropdown is replaced by a searchable list of dealer cards (logo or initial, name, code,
product count, selection tick). The confirm button says how many products will be copied.

## Why

The user found the native dropdown cheap-looking and wanted something more interactive.

## Implementation

- `src/admin/pages/dealers/DealerChoiceList.tsx` (new): native radios, so arrow keys work; search
  uses the shared `matchesSearch`.
- `DealerCatalog.tsx` `CopyModal`: uses it, with loading and empty states.

## Testing

`npx tsc -b` passes. Selection and look checked on a temporary page (since deleted); not checked
inside the signed-in admin.

## Risks / limitations

Lists up to the first 100 dealers, as before.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-08 | Claude | Created. |
