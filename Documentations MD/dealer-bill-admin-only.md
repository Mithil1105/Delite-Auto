# Dealer bill moves to the admin side

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Dealer bill moves to the admin side      |
| File           | `Documentations MD/dealer-bill-admin-only.md` |
| Branch         | `jay/features/dealer-admin-latest-updates` |
| Owner          | Jay                                      |
| Status         | Done; pushed, not merged to main     |
| Created        | 2026-12-23                               |
| Last updated   | 2026-12-23                               |

## Summary

Dealers no longer get any bill or print page in the dealer portal. Admin makes the bill from the dealer order window and prints it or saves it as a PDF.

## Why

From Jay's handwritten dealer-portal note: "Bill on admin side rather than dealer side." Delite should control the bill, so the dealer must not be able to produce one.

## Scope

Included:
- Removed from the dealer portal: the "PDF / Print" button on an order, the print page and its route, the GSTIN and billing address rows on the Account page, and the matching fields in the dealer API types.
- Added in admin: a "Make bill (print / PDF)" button in the dealer order window, shown only for confirmed or completed orders.

Not included:
- No server change. The dealer-portal function still sends the billing address and GSTIN in its responses; the portal no longer reads them.
- Payment terms, the cart wording about payment, the "How do I pay?" FAQ and the support category "Payment or invoice" were left, because they are commercial terms and a way to contact Delite, not a bill.
- No bill numbers or saved bill records: the bill uses the order number as its reference and is built on demand from the order.

## Implementation notes

- File: `src/admin/pages/dealers/orderBill.ts` — `buildBillHtml` builds a full HTML page (all text escaped); `canMakeBill` allows confirmed or completed orders.
- File: `src/admin/pages/dealers/DealerTabs.tsx` — the order window gets the button. It opens a new window straight from the click (so pop-up blockers allow it), fetches the dealer's legal name, GSTIN, billing address and payment terms with `adminDealers.get`, then writes the bill into that window. The bill has its own print button and prints on its own, so nothing else from the admin page appears.
- File: `src/dealer/pages/OrderPrint.tsx` — deleted; `src/dealer/DealerApp.tsx` route removed.
- File: `src/dealer/pages/Orders.tsx` — "PDF / Print" button removed.
- File: `src/dealer/pages/Account.tsx` — GSTIN and billing address rows removed; note reworded.
- File: `src/dealer/lib/dealerApi.ts` — `gstin` and `billingAddress` dropped from `AccountInfo`, and the `dealer` block dropped from the order detail type.

## Interfaces / data

No new endpoints or tables. Uses the existing admin calls `orders.get` and `dealers.get`.

## Dependencies

None.

## Testing / verification

- `npx tsc -b` passes.
- `npx vitest run src/admin src/dealer`: 35 files, 139 tests pass, including the new `orderBill.test.ts` (totals, dealer details, escaping, which statuses can make a bill).
- Not checked in a browser: both the admin and dealer screens need a sign-in.

## Known issues / follow-ups

- The bill is not a tax invoice (no invoice number series, HSN or tax split by rate). That needs a decision on invoice numbering first.
- Existing dealer bookmarks to `/orders/<id>/print` now land on the portal's not-found page.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-23 | Claude | Initial version: dealer bill removed, admin bill added (local only). |
| 2026-12-23 | Claude | Committed and pushed to jay/features/dealer-bill-homepage-lists. |
