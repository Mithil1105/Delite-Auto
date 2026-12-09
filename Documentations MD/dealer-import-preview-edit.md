# Edit rows in the price import preview

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Editable price import preview |
| File           | `Documentations MD/dealer-import-preview-edit.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done; `admin-dealers` deployed 2026-12-09; not yet tried in a signed-in browser; not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

In the Import prices window, every row of the preview gets an **Edit** button. Changing a price, tax basis,
dates or MOQ there is used when the file is imported, so it lands in the price grid and the database as a
draft without editing the Excel file and uploading it again.

## Why

Jay's request (2026-12-09), after importing the 422-row test file: "i want edit button option also there in
that preview so that we can edit there and based on that prices should be apply to tables also then to
database also means that manual work is going to be lesser". Today a wrong price in the file means fixing the
file and choosing it again.

## Scope

Included:
- Edit button on each listed preview row that names a known product (also on rows with a price or date error,
  so they can be fixed there). Fields: Dealer price, Tax, From, Until, MOQ.
- Edits are checked with the same rules as the file; problems show next to the box before saving the edit.
- "Edited" mark on changed rows and an "Undo edit" link.
- A search box over the preview rows, so rows beyond the first 200 can be found and edited.
- Edited values are imported as drafts like any other row (and MOQ applies at once, as for any import).

Not included: editing the product itself (a row whose product is not found stays an error, fix the file);
editing rows the preview lists as unchanged; changing many rows at once (see the bulk pricing window for that).

## Design

The server stays the only judge. The browser sends the file **plus a list of edits** (`{ line, price, tax,
from, until, moq }`); the server puts each edit over the matching file row before it parses and checks the
row, in both the preview and the import. So:

- a row's status, "Current → New" and result in the preview always come from the server;
- the import saves exactly what the preview showed, nothing the browser alone decided;
- an edit can never skip validation, and an edit for a line that does not exist is ignored.

After saving an edit, the screen asks for the preview again (with all edits) and redraws it. Edits are
cleared when the file or text changes, because line numbers would no longer match.

## Implementation notes

| Step | File |
|---|---|
| Edits override the cells of a file row before parsing | `supabase/functions/_shared/dealer/csv.ts` (`parsePriceCsv(text, edits)`) |
| Read and check the `edits` list; pass to preview and import; mark rows `edited` | `engine.ts` |
| `edits` argument and `edited` flag | `src/admin/pages/dealers/adminDealerApi.ts` |
| Edit button, inline editor, Edited mark, Undo, search | `src/admin/pages/dealers/DealerCatalog.tsx` (`ImportModal`) |
| The editor shown under a row | `src/admin/pages/dealers/ImportRowEditor.tsx` |
| Tests: server, window | `engine.import.test.ts` (4 new), `ImportEdit.test.tsx` (4 new) |

No database change. Only `admin-dealers` needs deploying.

## Interfaces / data

`prices.importPreview` and `prices.importCommit` accept an optional `edits` array (up to the file limit).
Each item: `line` (the file line number shown in the preview), and any of `price`, `tax` (`exclusive` or
`inclusive`), `from`, `until` (`yyyy-mm-dd` or empty to clear), `moq` (empty to leave as in the file), each at
most 40 characters. Preview rows gain `edited: boolean`.

## Dependencies

None. Builds on [dealer-price-import-speed.md](dealer-price-import-speed.md) (one-call save).

## Testing / verification

Done: server tests (an edit changes the saved price, a bad edit is an error naming the row, an edit for an
unknown line is ignored, edited rows are marked); window tests (edit opens, bad price blocks Save, saved edit
is sent and shown as Edited, Undo, search finds a row past the first 200).

## Known issues / follow-ups

Not tried by hand in a signed-in browser yet (admin sign-in needed); covered by 8 automated tests, whole suite and build pass. A row whose edit makes it the same as the price grid drops out of the list (it is counted as unchanged). Unchanged rows are not listed, so they cannot be edited here.


Each saved edit asks the server for the whole preview again (one Odoo lookup), so a very large file may take a
moment per edit.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Plan written; work started. |
| 2026-12-09 | Claude | Built: server applies edits before checking, Edit button and editor, Edited mark, Undo, search; `admin-dealers` deployed. |
| 2026-12-09 | Claude | Edits may carry `visible` ("yes"/"no"), checked like a file cell; rows can be ticked and changed together with Edit selected (see dealer-bulk-edit-selected.md). |
