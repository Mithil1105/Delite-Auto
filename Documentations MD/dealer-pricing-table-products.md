# Product images and details in the dealer price table

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Thumbnails and a product popup in Admin → dealer → Catalogue & Pricing |
| File           | `Documentations MD/dealer-pricing-table-products.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

The "Product / Variant" column shows each product's image. Clicking the image or name opens a
popup with the gallery, prices, order rules, description and an "Open in Odoo" button.

Dealer price boxes show Indian commas while typing, and each row has labelled "Volume pricing" and
"Price history" buttons with a one-line explanation above the table.

The Price history popup shows the current, lowest and highest price and the number of changes, a
step graph of the price over time, and a table in plain words (price, change, when it applied,
status, "Use again").

## Why

Owner request (2026-12-08): see which product each row is, and open it.

## Scope

Included: the price table. Not included: editing from the popup (the table does that), and any
server change.

## Implementation notes

- A popup was chosen over jumping to Odoo, so unsaved price edits stay on screen; Odoo opens in a
  new tab from the popup.
- File: `src/admin/pages/dealers/GridProduct.tsx` — `useProductImages` (one `catalog-products`
  request for the rows on screen; falls back to the `catalog-media` image) and `ProductDialog`.
- File: `src/admin/pages/dealers/DealerCatalog.tsx` — thumbnail and click handlers.
- `PriceInput.tsx` — grouped display (`18,00,000.00`), reports a value without commas and keeps
  the cursor in place. Used by the grid and the volume-pricing popup.
- Volume pricing / Price history sit in a "Pricing tools" column from 1440px; between 1280px and
  1439px they sit under the product name; below 1280px the row is a card. A badge counts the
  quantity prices set.
- `priceHistoryData.ts` (rows, graph points, axis amounts) and `PriceHistory.tsx` (popup body,
  recharts). The graph shows the single-unit price up to today; volume prices and drafts are in the
  table only. The line breaks where no price was in force. No server change (`prices.history`).
- "Open in Odoo" uses the existing `admin-odoo-link` function, which allows owner, admin and
  support. Other roles see an error message.

## Interfaces / data

No server or database changes.

## Dependencies

None. Works with the currently deployed functions.

## Testing / verification

- `GridProduct.test.tsx`: thumbnail shown, popup opens from the name.
- Browser check with real catalogue products on a temporary page (since removed): thumbnails and
  popup rendered, no console errors.
- `PriceInput.test.tsx`: grouping and cursor position. Layout checked with sample data at 1295 and
  1520px: no horizontal scroll.
- `priceHistoryData.test.ts`; popup viewed with sample records (one price and several).
- Not verified: "Open in Odoo" with a signed-in admin.

## Known issues / follow-ups

N/A

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Commas in dealer price boxes; labelled Volume pricing and Price history buttons |
| 2026-12-08 | Claude | Price history popup: summary, trend graph and plain-language table |
