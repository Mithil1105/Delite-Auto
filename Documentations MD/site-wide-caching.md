# Site-wide caching of private screens (admin, dealer portal, customer account)

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Remembered reads for admin, dealer and customer screens |
| File           | `Documentations MD/site-wide-caching.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done (front end only); not yet seen on the live site; merged to main 2026-12-22 |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-22 |

## Summary

Public data (catalogue, website content, built files) was already cached (`loading-and-caching.md`).
Private screens were not: admin lists refetched from scratch on every visit, and the dealer portal's
memory cache was lost on refresh. Now every private read is remembered and shown at once, and the real
request runs behind it and replaces it.

## Scope

- New `src/lib/sessionReadCache.ts` (`readPrivate` / `writePrivate` / `clearPrivateReads`): memory plus
  `sessionStorage`. Entries older than 15 minutes are ignored. Wiped when the signed-in person changes or
  signs out. Never `localStorage` (so private data is gone when the tab closes).
- Dealer portal and admin dealer pages: `readCache` in `src/dealer/lib/transport.ts` is now backed by it,
  so a page refresh still opens screens at once (it still empties after any write, as before).
- Admin screens: Overview, Orders, Payments (rows and totals), Reviews, Email delivery, Contact, Activity log.
  Each keeps the last answer per filter and page. After an admin changes something (approve a review,
  retry an email, change an enquiry status, retry a payment) the list loads fresh, so old values never flash.
- Customer account: order list (My Orders and the account overview share one entry).
- Added 2026-12-10: customer Addresses and Order detail (per order; cleared when a return is requested
  or the order is no longer available), admin Users and Media library (first page per search/filter;
  cleared after an upload or delete).
- Left fresh on purpose: Integrations (an old "connected" status would mislead). Customer Profile makes no
  request of its own. The admin product browser and storefront already use the public cache.

## Safety notes

Private data lives only in the tab's session storage and in memory. A remembered answer is only a first
paint: every screen still fetches the real data and replaces it, so nothing stays stale.

## Testing / verification

`src/lib/rememberedScreens.test.tsx` (addresses, order detail, admin users, media library show the
remembered answer before the server replies). `src/lib/sessionReadCache.test.ts` (write/read, session storage only, survives a refresh, 15-minute expiry,
clear by prefix). Type check clean; `src` and `supabase/functions/_shared` tests pass except the 3 old
`odooCheckoutHandoff` failures. Not measured on the live site.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Added the private read cache and applied it to the dealer portal, admin lists and customer orders. |
| 2026-12-10 | Claude | Extended the cache to customer addresses and order detail, admin users and media library. Integrations left fresh. |
| 2026-12-12 | Claude | Status corrected: the work is committed. Added the missing row in index.md. |
| 2026-12-22 | Claude | Merged to `main` with the rest of Jay's branches (loader, dealer portal, speed and caching); status updated. |
