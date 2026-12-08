# Dealer price Excel template

## Metadata

| Field          | Value                                                              |
|----------------|--------------------------------------------------------------------|
| Feature name   | Excel price template matching the dealer price grid                |
| File           | `Documentations MD/dealer-price-template.md`                       |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking`           |
| Owner          | Jay                                                                |
| Status         | `admin-dealers` deployed; website not published; not committed     |
| Created        | 2026-12-08                                                         |
| Last updated   | 2026-12-08                                                         |

## Summary

Admin → dealer → price list → Import: "Download template" now gives an Excel file with the price
grid's columns, filled with that dealer's products, with drop-downs for tax and dates.
The filled file can be chosen directly in the same dialog.

## Why

The old template was a CSV with different column names and one made-up example row. The user asked
for the columns of the table, a drop-down for including tax or not, and a calendar for From and Until.

## Scope

Included: the `.xlsx` template, reading `.xlsx` uploads, matching rows by product number, day-first
dates, MOQ updates.

Not included: a pop-up calendar. Excel cells have none without macros, so From and Until are
drop-down lists of dates (today and the next two years); a date can also be typed.

## Implementation notes

Columns: ID, Product / Variant, SKU, Public ref., Dealer price, Tax, From, Until, MOQ. ID, Product
and Public ref. are for reference. The grid's Visible and Status are left out at the user's request
(2026-12-08); visibility is changed in the price list.

- `src/admin/pages/dealers/priceSheet.ts` — new. Writes and reads `.xlsx` without a library. The
  upload is turned into CSV in the browser; the server still validates everything.
- `src/admin/pages/dealers/DealerCatalog.tsx` — import dialog: template button, `.xlsx` upload,
  preview lists only changed or faulty rows and counts the unchanged ones.
- `supabase/functions/_shared/dealer/csv.ts` — `ID` and `Visible` columns; `excl. tax`/`incl. tax`;
  dates as `dd-mm-yyyy` or `yyyy-mm-dd`, meaning midnight IST.
- `supabase/functions/_shared/dealer/engine.ts` — `resolveImport` matches by ID (many products have
  no SKU) and compares with what the grid shows, so an untouched row is "unchanged".

Rules:

- Prices and dates are saved as drafts and need Publish.
- MOQ applies on import, as it does in the grid.
- A `Visible` column (in a CSV, or a template downloaded earlier) is still read and applied.
- An empty price on a product that has none yet is left alone.
- A new product can be added on an empty line by SKU.

Fixed on the way: `08-12-2026` in a CSV was read as 12 August.

## Interfaces / data

- `prices.importPreview` rows gain `visible`, `priceChanged`, `changes`.
- `prices.importCommit` returns `updated` when MOQ or visibility changed.

## Dependencies

None new. Needs the `admin-dealers` deploy of 2026-12-08 (done). The same deploy shipped the removal
of the pack-size check (`dealer-moq-only.md`).

## Testing / verification

- `npx vitest run src/admin/pages/dealers/priceSheet` — round trip through the import engine:
  untouched file changes nothing; edits apply; bad number and date are reported.
- Excel 2013: the template opens, each drop-down is present, and the file saved by Excel reads back
  correctly.
- `npx vitest run` — all pass except the 3 older failures in `src/lib/odooCheckoutHandoff.test.ts`.
- Not checked: the dialog in a signed-in admin session.

## Known issues / follow-ups

- The old `Note` column is not in the template; a CSV with it still works.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Removed the Visible and Status columns from the template |
