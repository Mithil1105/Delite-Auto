# Dealer product requests (My Products)

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Dealers offer products to sell on Delite; an admin approves; Odoo gets the product |
| File           | `Documentations MD/dealer-product-requests.md` |
| Branch         | `jay/features/dealer-admin-latest-updates` |
| Owner          | Jay |
| Status         | Done; merged to main 2026-12-26. Recycle bin (2026-12-29) local pages, server deployed |
| Created        | 2026-12-26 |
| Last updated   | 2026-12-29 |

## Summary

A dealer fills in a product under **My Products** in the dealer portal. An owner or admin sees it under
Dealers, **Product requests**, and approves it, asks for changes or rejects it. Only an approval creates the
product in Odoo, from where the website already reads its catalogue.

## Why

Jay asked for dealers to be able to sell their products on Delite, with admin approval, and with the form
based on what Odoo needs for a listing.

## Scope

Included: the form with photos, the approval inbox, creating the product in Odoo, emails, count badges, activity log.

Not included: distributor Excel upload, stock or purchase orders, paying the dealer, editing a product after approval
(do that in Odoo), vehicle variants, showing shoppers which dealer supplied it.

## What Odoo needs

Checked on the live Odoo with the read-only `odoo-schema` function on 2026-12-26.

| Odoo field | Needed | Where it comes from |
|---|---|---|
| `name` | Required by Odoo | Dealer; admin can edit |
| `sale_ok`, `is_published` | Needed to show on the website | Set on approval; "Show it on the website" |
| `list_price` | Website price | **Admin** sets it, never the dealer |
| `description_sale` | Website description | Dealer; admin can edit. "Fits" is added at the end |
| `public_categ_ids` | Car/Bike, brand and type filters | Chosen from Odoo's own categories |
| `image_1920`, `product.image` | Main photo and gallery | Dealer's 1 to 6 photos |
| `default_code`, `barcode`, `weight`, `l10n_in_hsn_code` | Optional | Dealer, if filled in; sent only if this Odoo has the field |
| `description` | Staff-only note | Dealer name, request number, dealer price, and a marker |

GST rate, quantity and dealer price are for Delite's information. They are only written in the staff note: every sale
tax in this Odoo is set to 0%, and the website does not track stock. The admin is told to include GST in the price.

## Implementation notes

- File: `supabase/migrations/20261226090000_dealer_product_requests.sql` — table (no policies, service role only) and a private photo bucket.
- File: `supabase/functions/_shared/dealer/productRequests.ts` — all the rules, for dealer and admin. `engine.ts` only plugs it in.
- File: `supabase/functions/_shared/dealer/odooPort.ts` — `productOptions` and `createProduct`.
- File: `supabase/functions/_shared/dealer/deps.ts` — photo storage and the two emails.
- File: `src/dealer/pages/MyProducts.tsx`, `src/dealer/lib/productRequests.ts` — form, list, photo shrinking.
- File: `src/dealer/lib/usePhotoUploads.ts` — uploads each photo on its own, three at a time; cancel, retry, order kept.
- File: `src/components/ui/SelectMenu.tsx` — the designed dropdown (logos, search from 10 rows, keyboard, opens upwards when needed). Also used in the admin approval window.
- File: `src/dealer/lib/productSelectOptions.tsx` — rows and logos. Logos are Odoo's category images, the same as the Brands page.
- File: `src/dealer/components/ListingPreview.tsx` — "Preview": the product page, and the shop page. Keep the product page in step with `ProductDetail.tsx`.
- File: `src/dealer/components/ShopPreview.tsx`, `src/dealer/lib/useShopPreview.ts` — the shop page: the dealer's product among real ones, four to a page, with working filter, sort and paging. Vehicle, category, brand and sort are asked of the server; price and stock are checked in the browser after loading everything that matches. The dealer's product is hidden when it does not match, except on price (it has none yet). Opens on the product's type, or all car or bike products if that type has fewer than 3. Keep its card in step with `ProductCard.tsx`.
- File: `src/components/product/MediaLightbox.tsx`, `src/components/ui/Dialog.tsx` — Esc closes only the photo viewer when it is open over a dialog; new `xl` size.
- File: `src/dealer/lib/transport.ts` — `uploadApi` sends a photo with XMLHttpRequest, because `fetch` can't report progress.
- File: `src/admin/pages/dealers/ProductRequests.tsx` — inbox and approval window.
- File: `supabase/functions/odoo-write-check/index.ts` — also reports whether the Odoo login may create products.

Decisions:

- **No duplicates in Odoo.** A request is claimed (`publishing`) before Odoo is called, so two admins can't both create
  it. The product carries a `delite-request-<id>` marker; a retry finds it, even if archived, and does not create another.
- **Failure is safe.** If Odoo refuses, the request goes back to waiting and the admin sees why. A claim that never
  finished can be retried after 3 minutes.
- **An admin approves what they saw.** If the dealer edits meanwhile, approval is refused until refreshed.
- **Uploading** shows each photo at once in grey with its real percentage, then in colour once the server has saved it. Each has its own cancel.
- **The page only ever draws the small photo copy** (longest side 1280 px), never the dealer's original. Drawing several full-size photos made the preview lag. Photos are shrunk one after another as they are added; a photo shows "Preparing…" until its copy is ready.
- **The preview fits a computer screen without scrolling** (`Dialog size="full"`): the description sits beside the photos and long text has Read more. Phones swipe. Cart, wishlist and quantity work inside the preview only; Delite's own products open on the real site in a new tab.
- **Preview after approval** opens the real product page (`/product/<liveSlug>?yours=1`) while it is live on the website. Waiting, hidden and
  removed products keep the preview window, because they have no page a shopper can open.
- **The dealer's highlight** is a green banner and outline with a way back to My Products. The page removes `yours` from the address at once and
  remembers it for that tab only (`src/components/product/YourProduct.tsx`), so a shared link looks normal to shoppers. It is a mark, not a
  permission: typing `?yours=1` shows it too, and it reveals nothing private.
- **Logos are small copies.** The originals are up to 6.8 MB, so Supabase storage resizes them to 96 px. If there is no stored copy yet, the original is used, then the first letter. Supabase counts resized images in its plan usage.
- **The preview shows "Price set by Delite"**, because the dealer's price is not the public price.
- **Photos** are shrunk to JPEG in the browser (longest side 1280 px), checked by their bytes on the server, and kept private. A dealer can only
  use photos from their own folder. Photos removed from a form, or cancelled just as they finish, stay in the private bucket.
- **Owner and admin only** (`products.manage`), because approving sets a public price.

## Removing a product

| Case | What happens |
|---|---|
| Dealer, not approved yet or rejected | **Delete**: the request and its photos are deleted. It was never in Odoo. |
| Dealer, approved | **Ask to remove**, with a reason. It stays live until an admin answers; the dealer can cancel. |
| Admin accepts, or removes it directly | **Archive**: archived and unpublished in Odoo, off the website. The dealer sees "Removed" and the reason. |
| Admin says no | **Keep it**, with a reason the dealer sees. |
| Archived by mistake | **Unarchive** (admin only). Hidden unless "Show it on the website straight away" is ticked. |
| Open orders have the product | The archive window says how many. They carry on; no new ones can come in. |
| Odoo does not answer | Nothing changes and the admin sees why. |
| Archived or deleted in Odoo itself | The admin sees "Archived in Odoo" or "Deleted in Odoo". Archived can be unarchived here; deleted can't. |

- Never deleted in Odoo, because old orders and bills need the product.
- Odoo is changed first, then our record, so a failure in Odoo leaves both as they were.
- File: `supabase/migrations/20261226150000_dealer_product_archive.sql` — status `archived` and `removal_reason`. Apply before the functions.
- File: `src/dealer/components/RemoveProduct.tsx` — the dealer's delete and ask-to-remove window.

## History

Admin, Dealers, Product requests has three tabs: **Requests** (what to act on), **History** (each product once, with its latest decision) and **Activity** (a log of who did what).

- **Activity** opens on what admins did, and can show dealers or everyone. It also lists each time Odoo refused an
  approval, archive or unarchive (`product.odoo_refused`), which is not a decision and so is not in History.
- **Each dealer's own page** has a Product requests tab with that dealer's Requests and History (`dealerId` on `products.list`,
  `products.history` and `products.openCount`). Its activity is in that dealer's Activity tab, under the type "Product requests".
  Only owners and admins see the tab, because approving sets a public price.

- Each entry shows the decision, product, dealer, who did it, when, the reason, and for an approval the selling and dealer price.
- Filters: decision, dealer, from and to date (whole days, the admin's time zone), and search by name or number.
- **View** shows the product as it is now, with its buttons, and a timeline of everything that happened to it.
- It reads the existing append-only `dealer_audit_log`, so earlier decisions are included and nothing can be edited or deleted.
  A product its dealer deleted before approval keeps its history.
- File: `src/admin/pages/dealers/ProductHistory.tsx`. Server: `products.history` in `productRequests.ts`, `listProductHistory` in `supabaseRepo.ts`.

## Recycle bin and what moved (2026-12-29)

This replaces what the History section above says about the Activity tab, the timeline, and hiding or archiving from a request.

- Admin tabs are now **Requests, History**. The Recycle bin is its own page, `/admin/recycle-bin`, the last entry of the side menu
  (owner and admin). The Activity tab and the timeline in View are gone.
- **Delete** on a History line moves that product's history to the recycle bin at once. **Restore** puts it back.
- After 30 days it leaves the bin for good. The number of days (1 to 365) is saved on the Recycle bin page, is the same for all
  admins and also counts for what is in the bin already. Each item shows the date it will be removed.
- A new decision about the same product after a delete shows up in History again.
- Only the admin's view changes. The dealer's My Products, the request, the product and Odoo are not touched.
- `dealer_audit_log` is append-only and stays complete. `dealer_product_history_bin` stores up to which log entry a product is
  hidden (`upto`), and up to which it is gone for good (`purged_upto`). An hourly database job
  (`pg_cron`, `purge-product-history-bin`, `private.purge_product_history_bin()`) removes what is due, also when nobody opens the admin.
  The page and Restore check the time as well, so an item is never shown or restored late.
- Each dealer's Activity tab leaves out everything about products (`exceptEntity` in `audit.list`).
- Hide, show, archive and unarchive are on the admin **Products** page, see `admin-products-page.md`. A request has "Open in Products".
  Archive and Keep it stay on a request only when its dealer asks to remove the product, because that needs an answer.
- Server: `products.historyDelete`, `products.historyRestore`, `products.bin`, `products.binDays`.
  Files: `src/admin/pages/recycle-bin/RecycleBin.tsx`, `ArchiveProductModal.tsx`, migrations `20261229090000_dealer_product_history_bin.sql`
  and `20261229120000_purge_product_history_bin.sql`.

## Interfaces / data

`dealer-portal`: `products.options`, `products.list`, `products.uploadPhoto`, `products.save`, `products.delete`, `products.askRemoval`, `products.cancelRemoval`.
`admin-dealers`: `products.options`, `products.list`, `products.openCount`, `products.approve`, `products.requestChanges`, `products.reject`, `products.openOrders`, `products.history`, `products.archive`, `products.unarchive`, `products.setVisible`, `products.keep`.
Statuses: `pending`, `changes_needed`, `rejected`, `publishing`, `approved`, `archived`.

## Dependencies

Apply the migration first, then deploy `admin-dealers` and `dealer-portal`, then publish the website. The Odoo login
must be allowed to create `product.template` and `product.image`; run `odoo-write-check` to see.

## Testing / verification

- `engine.products.test.ts`: approval reaches Odoo once with the right values, Odoo failure and retry, changes and stale
  approval, dealers kept apart, bad input, other admin roles refused.
- `odooPort.products.test.ts`: the exact values sent to Odoo, no second copy on a retry, a failed extra photo, no permission.
- `ShopPreview.test.tsx`: position, no duplicate, paging, filters, sort, nearly empty type, shop unreachable, cart and wishlist.
- `SelectMenu.test.tsx`: search, arrow keys, Esc, clearing the red message, logo fallback.
- `usePhotoUploads.test.tsx`: order, three at a time, cancel one, retry, closing the form.
- Live `odoo-write-check` on 2026-12-26: the Odoo login may create `product.template` and `product.image`.
- Both screens were used in a browser with sample data (temporary page, removed): form checks, photo upload, send, approve, mobile width.
- Type check and build pass. The full test run has only the 3 known `odooCheckoutHandoff` failures (missing local setting).

## Known issues / follow-ups

- Tried on the live Odoo on 2026-12-26 with PRD-00001: approve, archive and unarchive work.
- A brand that is not in `BRAND_CATEGORY_IDS` (for example Audison) is not in the list; the dealer picks "Other brand" and types it.
- The website's catalogue is cached, so an approved product can take a short while to appear.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-26 | Claude | Initial version. Migration applied to the live database; functions not deployed. |
| 2026-12-26 | Claude | Deployed `admin-dealers`, `dealer-portal`, `odoo-write-check`; Odoo permission confirmed; Odoo call tests added. |
| 2026-12-26 | Claude | Photo uploads: grey preview, progress, cancel and retry per photo, smaller files, three at a time. Page only, no deploy. |
| 2026-12-26 | Claude | New dropdowns with brand logos and search; Preview button for the product page and shop card. Page only, no deploy. |
| 2026-12-26 | Claude | Preview no longer lags (small photo copies only); the shop view shows the product among real Delite products. Page only, no deploy. |
| 2026-12-26 | Claude | Preview and Edit on each sent product are now buttons, not text links. Page only, no deploy. |
| 2026-12-26 | Claude | Preview fits the screen without scrolling, and its filter, sort, paging, cart, wishlist and links work. Removed the dots from Approve, Ask for changes and Reject. Page only, no deploy. |
| 2026-12-26 | Claude | Archive and unarchive for admins; delete before approval and ask-to-remove for dealers; warning for open orders; notices changes made in Odoo itself. |
| 2026-12-26 | Claude | Archive migration applied and `admin-dealers`, `dealer-portal`, `odoo-write-check` deployed. Not yet checked: whether the Odoo login may change products (`write`), which Archive needs. |
| 2026-12-26 | Claude | History tab for admins: every decision with who, when and why, filters, search, and a timeline per product. |
| 2026-12-26 | Claude | Activity tab; Product requests tab on each dealer's page, and a product type in their Activity tab; logs what Odoo refused; short dropdowns no longer scroll. |
| 2026-12-26 | Claude | `admin-dealers` deployed with the Activity tab. First real archive worked, so the Odoo login may change products. |
| 2026-12-26 | Claude | Product photos in the Activity tab and in each dealer's Activity tab (`lookups.requestPhotos`). |
| 2026-12-26 | Claude | One-click "Hide from website" and "Show on website" (`products.setVisible`): changes Odoo directly, logged, no email. Timeline sits beside the product. Unarchive tried on the live Odoo by Jay: works. |
| 2026-12-26 | Claude | History shows each product once, with its latest decision and the number of changes (`perProduct` on `products.history`). View has every step; Activity stays the full log. |
| 2026-12-26 | Claude | "Back to My Products" on the add and edit form, which now shows without the list below it. Preview of a live product opens its real page on the website, highlighted for the dealer (`liveSlug` on `products.list`, built by the new `_shared/odoo/slug.ts`). Both functions deployed; pages local only. |
| 2026-12-29 | Claude | Delete on History, Recycle bin with Restore and a number of days; Activity tab and timeline removed; no product entries in the dealer Activity tab; hide and archive moved to the Products page. Migration applied and `admin-dealers` deployed; pages local only. |
| 2026-12-29 | Claude | Recycle bin is its own page at the bottom of the side menu, no longer a tab; hourly database job removes items on the saved day. Migration applied (switches on `pg_cron`) and tried in a rolled-back run. Pages local only. |
| 2026-12-29 | Claude | The message after deleting from History is red with a bin icon, not green. Page only. |
| 2026-12-29 | Claude | Rows in History and the Recycle bin are in columns with less text. The bin labels items "Deleted"; History says where a brought-back product is now ("On website" or "Hidden") instead of "Unarchived". Page only. |
