# Pagination: Previous / Next and go-to-page, above and below every list

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | One shared pager for the admin and dealer lists |
| File           | `Documentations MD/admin-pagination.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done; merged to main 2026-12-29 |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-29 |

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

- `src/components/ui/usePaging.tsx` (2026-12-29): `LIST_PAGE_SIZE` (10), and `usePaging`, which brings the top of the
  list back into view on a page change and opens the last page when a filter or removal leaves fewer pages. Used by
  Dealers, Support requests, Product requests and its History, and the portal's Orders, Catalogue, My Products and
  Support. All ask for 10 except the Catalogue grid (12, full rows). My Products and Support arrive whole from the
  server (newest 100 and 50) and are split in the browser.

- **Instant page changes** (2026-12-29): `blockFor(page, pageSize, blockSize)` in `usePaging.tsx`. A list asks for a
  block of rows once and turns its pages in the browser; the server is asked again only when a page falls outside the
  block. Blocks: Dealers, Support requests, dealer Orders (admin and portal), Orders, Payments, price grid 100; Product
  requests, History, Recycle bin 50; portal Catalogue 48; Reviews, Activity, Activity log, Email delivery 200. Never ask
  for more than the server's own maximum. Order lists are never loaded ahead (reading them re-sends waiting orders to
  Odoo). "Deleted the only row" looks at the rows on the page, not the block. Lists that showed 50 a page still do.

## Interfaces / data

`dealers.list` reads its numbers with one database function, `dealer_list_stats` (see `site-wide-speed.md`).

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
| 2026-12-29 | Claude | Dealer lists show 10 per page with the bar above and below; a page change shows the top of the list; too high a page opens the last one. New `usePaging`. Local only. |
| 2026-12-29 | Claude | Page changes no longer wait for the server: lists load a block and turn pages in the browser. The Recycle bin's Products section now shows 10 a page like the others. |
| 2026-12-29 | Claude | Dealers list: the ⋮ menu is drawn over the page (`RowMenu`, a portal), so opening it no longer makes the table scroll or leaves an empty strip; it opens upwards near the bottom of the screen. No trailing dots on Suspend and Archive. Local only. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
| 2026-12-29 | Claude | Previous, Next and the page box are 40 px tall on phones. Local only. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
