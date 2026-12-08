# Admin "Preview as dealer"

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | "Preview as dealer" that looks like the dealer portal, with product images |
| File           | `Documentations MD/dealer-admin-preview.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

The admin preview now shows the dealer's header, sidebar and "My Catalogue" page with product
images, category chips, search and a read-only product view.

## Why

Owner request (2026-12-08): the old preview was a list of names and prices only.

## Scope

Included: the catalogue and product view, with unpublished draft prices.

Not included: Overview, Orders, Support and Account pages (shown in the sidebar, not clickable),
cart and ordering.

## Implementation notes

- File: `src/admin/pages/dealers/DealerPreview.tsx` — replaces the modal in `DealerCatalog.tsx`.
- It reuses the portal's `ProductCard` (new optional `onSelect`) and sidebar list
  (`src/dealer/lib/nav.ts`), so cards stay identical to the portal. The header is a copy of the
  markup in `DealerShell.tsx`; change both together.
- Loads all of the dealer's products (48 per request, at most 480), then filters in the browser.
- Product view images and description come from the public catalogue
  (`ProductGallery.tsx`, shared with the [product picker](dealer-product-picker.md)).

## Interfaces / data

No server changes. `adminDealers.previewCatalog` now passes `page` and `pageSize`.

## Dependencies

None. Works with the currently deployed functions.

## Testing / verification

- Type checks, tests and build pass.
- Browser check with real catalogue images and sample prices on a temporary page (since removed):
  catalogue grid and product view, no console errors.
- Not verified inside a signed-in admin session.

## Known issues / follow-ups

N/A

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
