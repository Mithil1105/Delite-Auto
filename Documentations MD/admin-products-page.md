# Admin Products page

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | See every Odoo product and hide, show, archive or bring it back |
| File           | `Documentations MD/admin-products-page.md` |
| Branch         | `jay/features/dealer-admin-latest-updates` |
| Owner          | Jay |
| Status         | Done; merged to main 2026-12-29 |
| Created        | 2026-12-29 |
| Last updated   | 2026-12-29 |

## Summary

`/admin/products` was a read-only list of what is on the website. It now lists every product in Odoo that can be sold, and a
click on one opens its buttons: Hide from website or Show on website, Preview, Open in Odoo, Archive or Unarchive.

## Why

Jay asked for these buttons on all products, in one place, instead of inside dealers' product requests.

## Scope

Included: filter (all except archived, on website, hidden, archived), search by name or SKU, the buttons, `?id=` to open one product.

Not included: changing names, prices or photos (do that in Odoo) and deleting. Nothing is ever deleted in Odoo.

## Implementation notes

- File: `src/admin/pages/products/ProductBrowser.tsx` — list and product window.
- File: `src/admin/pages/dealers/ArchiveProductModal.tsx` — asks once, warns about open orders. Shared with Product requests.
- File: `supabase/functions/_shared/dealer/websiteProducts.ts` — the rules.
- File: `supabase/functions/_shared/dealer/odooPort.ts` — `websiteProducts` and `allWebsiteProducts`, never from the display cache.
- A product that came from a dealer goes through `productRequests.ts`, so the dealer's page, reason and email stay right. Archiving it needs a reason.
- Unarchive always brings a product back hidden; Show on website is a second click.
- The whole list loads once behind the first page (`website.allProducts`, up to 5,000 products). Filter, search and pages then
  happen in the browser. Above 5,000 the server filters. See [filter-speed.md](filter-speed.md).
- The website's catalogue is cached, so a change can take a short while to show there.

## Interfaces / data

`admin-dealers`: `website.products`, `website.allProducts`, `website.product` (permission `products.view`: owner, admin, merchandising), and
`website.openOrders`, `website.setVisible`, `website.archive`, `website.unarchive` (`products.manage`: owner, admin).
Merchandising sees the list without change buttons and without dealer names. Changes to products without a dealer are logged in
`dealer_audit_log` as `website_product.*` with no dealer.

## Dependencies

The Odoo login must be allowed to change `product.template`.

## Testing / verification

- `engine.products.test.ts` ("Products page", "recycle bin"), `odooPort.products.test.ts`, `ProductBrowser.test.tsx`.
- Used in a browser with sample data. The buttons have not been pressed on a real product by Claude.

## Known issues / follow-ups

- None.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-29 | Claude | Initial version. |
| 2026-12-29 | Claude | Filter, search and pages work in the browser once the whole list is loaded. Not pushed. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
