# Preview as dealer: the real dealer portal, read-only

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Full read-only portal preview for admins |
| File           | `Documentations MD/dealer-preview-full-portal.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done; `admin-dealers` deployed 2026-12-09; not seen in a signed-in admin; not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

The admin's "Preview as dealer" used to be a hand-made copy of only My Catalogue. It is now the dealer portal
itself: Overview, My Catalogue (with product pages), Orders (with order pages), Support and Account, the same
screens, filters, search and look the dealer gets, showing this dealer's data including unpublished draft prices.

## How it works

- `src/admin/pages/dealers/DealerPreview.tsx` mounts the portal's own `DealerShell` and pages in a separate React
  tree inside the pop-up, with its own in-memory address, so it never moves the admin's address bar.
- `src/dealer/lib/transport.ts`: while a preview is open (`setDealerPreview`), the portal's reads are sent to the
  admin action `preview.read`; any other portal action (cart, order, support, account change, sign-out) is
  refused with "This is a preview. Nothing can be changed here."
- `engine.ts` `preview.read` (permission `dealers.view`, scoped to the admin's allowed dealers like the other
  dealer actions): only me.essential/extra, catalog list/categories/get, orders list/get, support list, team
  list, account get. Catalogue prices include drafts. Orders list does not retry failed syncs; order detail never
  refreshes from Odoo.
- The shell hides the bell, cart, sign-out and the cart provider in a preview. Reads are remembered for the visit.

## Testing / verification

`engine.previewRead.test.ts` (reads answered, drafts visible, writes refused), `engine.idor.test.ts` (a manager
limited to another dealer is refused), `transport.test.ts` (routing and refusal), `PreviewPortal.test.tsx`
(Overview and My Catalogue render inside the pop-up; nothing goes to the dealer API; admin address unchanged).

## Known issues / follow-ups

Not viewed in a signed-in admin session. Pop-up sidebar is not pinned to the pop-up edge.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Preview as dealer now runs the real portal screens read-only via `preview.read`. |
