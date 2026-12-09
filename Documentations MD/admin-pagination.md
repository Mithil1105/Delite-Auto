# Pagination: Previous / Next and go-to-page, above and below every list

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | One shared pager for the admin and dealer lists |
| File           | `Documentations MD/admin-pagination.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done (front end only); not yet tried while signed in; not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

Every paged list in the admin panel and the dealer portal now has the same pager **above and below** the list:
Previous, "Page [ box ] of N" (type a page number and press Enter), and Next. The next page
is no longer a long scroll to the bottom away, and any page can be reached directly.

## Why

Jay (2026-12-09): the dealer Catalogue & Pricing grid had Previous / Next only at the bottom, and no way to jump
to a page. Asked for the same on every pagination, on both sides of the table.

## Scope

Included (all use `src/components/ui/Pager.tsx`):
- Admin dealers: Catalogue & Pricing grid, dealers list, dealer Orders and Activity tabs, "Preview as dealer"
  product grid, Add-products window, Support requests.
- Admin: Orders, Payments, Reviews, Products, Activity log, Email delivery.
- Dealer portal: Catalogue and Orders.

Not included: the public shop (it already has numbered page buttons and its own design and languages), and
lists that load every page in the background (Bulk pricing, Select all matching).

Also in this change (Activity tab): the "Add name" / "Edit name" button under a person was removed (a user's
name can still be set from Access → Edit), and each entry shows its first detail line, with the rest behind
**View more / View less**.

## Design

- `Pager({ page, totalPages, onPage, summary?, className? })`; pages are numbered from 1 (the admin lists that
  count from 0 convert at the call site). It draws nothing for a single page.
- The page box takes digits only; Enter or leaving the box moves to that page (there is no Go button), clamped to 1..last. The page
  you are already on does nothing. The box follows the page when it changes from outside.

## Implementation notes

- Files: `src/components/ui/Pager.tsx` (new) and the lists above. Payments and Reviews keep their "x–y of z"
  line when there is only one page.
- Dealer portal Orders keeps the page in the address (`?page=`) through a small `goPage`.

## Interfaces / data

None. No server or database change.

## Dependencies

None.

## Testing / verification

- `Pager.test.tsx` (4 tests): Previous/Next and their limits, jump by Enter with clamping, ignoring letters /
  empty / the same page, following an outside change, nothing for one page.
- `DealersListPager.test.tsx`: a real list has two pagers; the top one jumps to page 4, the bottom Next goes on.
- Checked in a real browser: jump to 6 from the top, Next at the bottom, both show page 7.
- Not tried on the signed-in screens.

## Known issues / follow-ups

The public shop's pager was left as it is; say if you want the go-to-page box there too.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Added the shared pager and put it above and below every admin and dealer-portal list; removed "Add name" from the activity log and collapsed entry details behind View more / View less. Front end only. |
| 2026-12-09 | Claude | Removed the Go button: type a page and press Enter (or leave the box) to jump. |
