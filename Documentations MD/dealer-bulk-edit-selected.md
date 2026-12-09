# Edit selected products together (Catalogue & Pricing)

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Edit selected: change many products at once |
| File           | `Documentations MD/dealer-bulk-edit-selected.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done; `admin-dealers` deployed 2026-12-09; not yet tried while signed in; not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

Tick products in a dealer's Catalogue & Pricing grid and click **Edit selected**: one window sets the same
Dealer price, Tax, From, Until, MOQ and Visible on all of them. A "Select all N matching" link ticks every
product that matches the search or filter, across pages.

## Why

Jay (2026-12-09): giving several products the same dates (or tax, MOQ, ...) meant opening each row. Today
Bulk pricing only raises or lowers prices; nothing sets dates, tax, MOQ or visibility on a selection.

## Scope

Included:
- **Edit selected** button in the selection bar. Every field starts as "Leave as is"; only what you set changes.
  - Dealer price: set to ₹, or increase / decrease by % or ₹ (same rules as Bulk pricing).
  - Tax: excl. tax / incl. tax.
  - From / Until: set a date, or clear it.
  - MOQ: set a whole number.
  - Visible: visible / hidden.
- Price, tax and dates become **unsaved edits** in the grid (nothing is saved yet): you review them, then
  Save draft and Publish, exactly as with Bulk pricing.
- MOQ and Visible are **live at once** (that is how they already work on a single row), so the window says so
  before you apply. Hiding a product also removes it from open carts, as hiding one row does.
- Click a row's empty space (or its plain text) to tick it; the price box, dropdowns, dates, MOQ, Visible,
  Price history, the product picture and name, and labels keep doing their own job. A selected row is lightly
  shaded, and nothing is ticked while the admin is selecting text to copy.
- "Select all N matching" under the grid when the whole page is ticked and there are more pages.
- Rows that cannot take the change are skipped and counted, not guessed: no price yet (tax/dates/percent need
  a price), a price that would drop to zero, or an Until that is not after From.

- **The same window inside the import preview** (2026-12-09): each previewable row has a tick box (the header box
  ticks every row), clicking a row's empty space ticks it, and the selection bar has **Edit selected** and
  "Select all N rows" (every row in the list after the search, not just the 200 drawn). The window is the same
  `BulkEditDialog`; Apply turns the values into the same per-row edits the row editor makes (price, tax, From,
  Until, MOQ, plus **Visible**) and asks the server for one fresh preview. Nothing is saved until Import: MOQ
  and Visible take effect for the dealer when the import runs, prices, tax and dates become drafts. Rows that
  cannot take a price/date change are skipped and counted, as in the grid. A row edited on its own afterwards
  keeps the Visible that Edit selected set.

Not included: per-tier prices, quantity multiple, notes.

## Design

- The planning is a pure function (`planBulkEdit` in `bulkEdit.ts`) so every rule is unit tested: it takes the
  rows, what each row's boxes show now, and the fields to change, and returns the edits plus skipped counts.
- The window loads every assigned row (pages of 200, like Bulk pricing) and keeps the ticked ones, so ticks
  made on other pages count.
- MOQ / Visible use one new server action, `catalog.updateAccessMany`: one read, one write, one activity
  entry for any number of products (the rule from [dealer-price-import-speed.md](dealer-price-import-speed.md):
  never one call per row).

## Implementation notes

| Step | File |
|---|---|
| `catalog.updateAccessMany` (permission `pricing.manage`; refreshes the dealer view) | `supabase/functions/_shared/dealer/engine.ts` |
| `deleteCartItems` (one call) | `ports.ts`, `memory.ts`, `supabaseRepo.ts` |
| Planning rules | `src/admin/pages/dealers/bulkEdit.ts` |
| The window | `src/admin/pages/dealers/BulkEditModal.tsx` |
| Button, "Select all N matching", applying edits | `src/admin/pages/dealers/DealerCatalog.tsx` |
| API call | `src/admin/pages/dealers/adminDealerApi.ts` |
| Tests | `bulkEdit.test.ts` (7), `BulkEditModal.test.tsx` (4), `engine.bulkAccess.test.ts` (4) |

No database change; only `admin-dealers` is deployed.

## Interfaces / data

`catalog.updateAccessMany` `{ dealerId, variantIds (1..2000), minQty?, isVisible? }` (at least one of the two)
returns `{ updated, unchanged, notAssigned }`.

## Dependencies

Builds on Bulk pricing (`BulkPricing.tsx`, `bulkPrice`) and the grid's unsaved-edit model.

## Testing / verification

Done: 15 new tests: planning rules (set / adjust price, tax, dates set and clear, skips); server action (one
write for 120 products, hidden products leave carts, unchanged and unassigned counted, needs a field and a sane
MOQ); window (nothing applies until a field is set, dates become unsaved edits with skips explained, MOQ and
Visible go to the server with the live warning, a refusal keeps the window open). The window's layout was
checked in a real browser with a temporary page (removed). Not covered by an automated test: the "Select all N
matching" link in the grid, and nothing was tried while signed in as an admin.

## Known issues / follow-ups

Pressing Esc in the import preview's Edit selected window closes only that window (windows now keep a stack; see `Modal`).

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Plan written; work started. |
| 2026-12-09 | Claude | Rows are ticked by clicking their empty space (`GridLine`, `GridLineSelect.test.tsx`, 3 tests); selected rows shaded. Front end only. |
| 2026-12-09 | Claude | Built: Edit selected window, `catalog.updateAccessMany`, Select all N matching; `admin-dealers` deployed. |
| 2026-12-09 | Claude | Same window in the import preview (`BulkEditDialog`, tick boxes, select all rows); import edits accept `visible`; Esc closes only the top window. Tests added; `admin-dealers` redeployed. |
