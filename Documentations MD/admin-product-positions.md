# Setting product positions from admin

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Setting product positions from admin     |
| File           | `Documentations MD/admin-product-positions.md` |
| Branch         | `jay/features/dealer-admin-latest-updates` |
| Owner          | Jay                                      |
| Status         | Done; pushed, not merged to main     |
| Created        | 2026-12-23                               |
| Last updated   | 2026-12-23                               |

## Summary

In every admin product picker, a product can now be dragged to a new place or given a position number, in addition to the existing up and down arrows.

## Why

Jay wants to decide from admin which product sits where on the landing page. Before, the only way was one step at a time with two small arrows.

## Scope

Included: the shared product picker, so Featured, New Arrivals, Trending, homepage section product lists, Deals and blog products all get it.

Not included: no storefront, database or server change. The storefront already shows products in the saved order. Homepage section order already had its own drag and arrows.

## Implementation notes

- File: `src/admin/components/AdminProductPicker.tsx` — `moveTo(from, to)` replaces the old one-step swap; rows are draggable; each row has a position box applied on Enter or when you leave it. Out-of-range numbers go to the first or last place; an empty box changes nothing.
- File: `src/hooks/useMerchandisingCms.ts` — unchanged; `useMerchandisedProducts` already keeps the stored id order.

- File: `src/admin/components/AdminProductPicker.tsx` — rows slide to their new place (320 ms) and the moved product is lit up briefly; no animation with reduced motion.
- File: `src/admin/pages/merchandising/{Featured,NewArrivals,Trending,Categories}.tsx` — Publish now saves unsaved changes first. Before, it published the old draft and still said "Published", so a new order never reached the site.
- File: `src/admin/services/cmsService.ts` — a successful publish clears this browser's stored copy of published content.

- File: `src/admin/pages/merchandising/minimums.tsx` — at least 4 products (or visible categories) per list, or none at all (the site then fills the row itself). A red message and a disabled Publish show it on each tab; Publish also checks the saved drafts of the other three tabs, because one publish sends all four.
- File: `src/services/cms/publishSignal.ts` — after a publish, admin sends an empty Supabase Realtime broadcast; open pages drop stored content and read it again (homepage sections, product lists, promotions, deals, header and footer; not SEO text). A tab returned to after a minute also re-reads. No database change.

## Interfaces / data

Unchanged: the CMS still stores an ordered list of Odoo product ids.

## Dependencies

None.

## Testing / verification

- `src/admin/components/AdminProductPicker.test.tsx` (3 tests): typed position, out-of-range and empty input, drag and drop.
- `npx vitest run src/admin` and `npx tsc -b` pass.
- Move animation checked in the browser on a temporary test page. Publishing was not tried: admin needs a sign-in.

## Known issues / follow-ups

- Dragging uses the browser's drag and drop, which does not work by touch on phones; the position box and arrows do.
- Changes appear on the live site only after Save draft and Publish.

- Footer, Hero, Navigation and SEO editors can still publish without your unsaved changes.
- Live update reaches the public site only after this code is deployed. Until then only pages running this code update by themselves.
- Save draft never changes the website; Publish does. One Publish sends the saved drafts of all four product-list tabs.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-23 | Claude | Initial version (local only). |
| 2026-12-23 | Claude | Publish saves first in the merchandising editors; move animation added. |
| 2026-12-23 | Claude | Minimum of 4 per homepage list with red warning; open pages update after Publish. |
| 2026-12-23 | Claude | Committed and pushed to jay/features/dealer-bill-homepage-lists. |
