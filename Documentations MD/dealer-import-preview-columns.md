# Import preview shows the same columns as the Excel template

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Import preview mirrors the price template |
| File           | `Documentations MD/dealer-import-preview-columns.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done; `admin-dealers` deployed 2026-12-09; not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

The Import prices preview shows the template's own columns, in the template's order, with no sideways scroll:
ID, Product / Variant, SKU, Public ref. (₹), Dealer price (₹), Tax, From, Until, MOQ. A Result column (what the
import will do, and any error) and the Edit button sit at the end.

## Why

Jay (2026-12-09): the Excel file has ID, Product / Variant, SKU, Public ref., Dealer price, Tax, From, Until and
MOQ, but the preview showed something different (Line, SKU / ID, Product, Current, New, Result). Every column of
the file should be visible in the preview, without scrolling sideways.

### Root cause

1. The preview table was written as a report of what the import will do, not as a copy of the sheet. It never
   drew Tax, From, Until or MOQ, although the server already sends them.
2. Two values were never sent: the product's public reference price, and the product's own SKU (the preview
   showed the SKU cell of the file, which is empty in a downloaded template).
3. The table had no fixed column widths and sat in a narrow window (`max-w-5xl`), so simply adding columns would
   have forced a horizontal scroll.

## Scope

Included:
- Column order and names as in `priceSheet.ts` (`HEADERS`), dates as dd-mm-yyyy like the sheet.
- Dealer price shows the value that will be imported, with the grid's current price under it ("was ₹…") when
  they differ (this replaces the old Current column).
- The line number sits under the ID (an error or an edit names the line).
- Fixed-width table that wraps long names; a wider window; no horizontal scroll. The list still scrolls
  vertically, because a file can have thousands of rows.
- Server sends `publicPricePaise` and `productSku` on each row.

Not included: changing the template, the import rules or Publish.

## Design

| Column | Source |
|---|---|
| ID (+ line) | `variantId`, `line` |
| Product / Variant | `productName` (+ Edited mark) |
| SKU | `productSku` (the product's SKU, or the file's) |
| Public ref. (₹) | `publicPricePaise` |
| Dealer price (₹) | `newPricePaise`, and "was" `currentPricePaise` |
| Tax | `taxBasis` |
| From / Until | `startsAt` / `endsAt` |
| MOQ | `minQty` (blank when the file leaves it alone) |
| Result | `action`, `changes` or `errors`; Edit / Undo edit |

## Implementation notes

| Step | File |
|---|---|
| Send `publicPricePaise`, `productSku` | `supabase/functions/_shared/dealer/engine.ts` |
| Row type | `src/admin/pages/dealers/adminDealerApi.ts` |
| Table with the template's columns, fixed widths | `src/admin/pages/dealers/DealerCatalog.tsx` (`ImportModal`) |
| Window width option | `src/admin/pages/dealers/dealerAdminUi.tsx` (`Modal`) |
| Tests | `ImportModal.test.tsx`, `engine.import.test.ts` |

Only `admin-dealers` needs deploying; no database change. If an older function is still deployed the new
columns show "—" instead of failing.

## Interfaces / data

`prices.importPreview` rows gain `publicPricePaise: number | null` and `productSku: string | null`.

## Dependencies

[dealer-import-preview-edit.md](dealer-import-preview-edit.md) (the Edit button and editor live in this table).

## Testing / verification

Done: 3 new tests (the headings are the template's, in order, plus Result, and a row's values sit in the right
cells; the table is fixed-width and hides side-scroll; the old price shows as "was ₹…"; the server sends the
public price and SKU). Also measured in a real browser with a temporary page (removed afterwards) in a 1024 px
wide window: the table is as wide as its box (no sideways scroll) with the inline editor open and a wrapped
error row. Not yet seen with a real signed-in import.

## Known issues / follow-ups

On a very narrow screen the columns get tight (text wraps instead of scrolling). The admin area is used on
desktop.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Root cause and plan written; work started. |
| 2026-12-09 | Claude | Built: template columns in the preview, fixed widths, wider window, server sends public price and SKU; `admin-dealers` deployed. |
