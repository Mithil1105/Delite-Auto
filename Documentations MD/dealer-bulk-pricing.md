# Bulk pricing in the dealer price grid

## Metadata

| Field          | Value                                              |
|----------------|----------------------------------------------------|
| Feature name   | Bulk pricing in the dealer price grid              |
| File           | `Documentations MD/dealer-bulk-pricing.md`         |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` |
| Owner          | Claude                                             |
| Status         | Done (server deployed; website not published)      |
| Created        | 2026-12-08                                         |
| Last updated   | 2026-12-08                                         |

## Summary

A "Bulk pricing" button raises or lowers many dealer prices at once, by percentage or rupee amount.
It replaces the per-row "Volume pricing" button.

## Why

The admin asked for one place to change many prices, and for volume pricing to be removed.

## Scope

Included: increase/decrease by % or ₹, product search, select all, preview of old and new price,
new prices filled into the Dealer price boxes (saved only by Save draft, live only after Publish).
Removed from the screen: volume pricing and its "apply this price to all variants" action, and the
old "Adjust prices by %" button. Volume prices still work if present (CSV import); none existed on
the live database on 2026-12-08.

## Implementation notes

- File: `src/admin/pages/dealers/BulkPricing.tsx` — the dialog and `bulkPrice`. Lists every assigned
  product, not just the grid page. The change applies to the figure currently in the price box.
- File: `src/admin/pages/dealers/DealerCatalog.tsx` — button, filling the boxes, Save draft now sends
  prices in batches of 50.
- File: `supabase/functions/_shared/dealer/engine.ts` — new action `prices.saveDrafts`. One request
  per product would exceed the 300-per-minute limit for large selections.
- The server actions `prices.bulkAdjust`, `prices.removeTier` and `prices.applyToVariants` remain
  but the website no longer calls them.

## Interfaces / data

`prices.saveDrafts { dealerId, items: [{ variantId, pricePaise, taxBasis, startsAt, endsAt }] }`,
1 to 100 items, needs `pricing.manage`. All rows are checked before any is saved. No migration.

## Dependencies

None.

## Testing / verification

- 282 tests, type check and build pass. New: `BulkPricing.test.tsx`, one case in
  `engine.e2e.test.ts`, and the action added to `engine.idor.test.ts`.
- `admin-dealers` deployed 2026-12-08.
- Dialog viewed at desktop and 375 px with sample products. Not tried in a signed-in admin session.

## Known issues / follow-ups

- Saving hundreds of prices runs in batches; if a later batch fails, earlier ones stay as drafts.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
