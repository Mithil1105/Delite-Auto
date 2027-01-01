# Recycle bin for services, orders, payments and dealer orders

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Delete and Recycle bin sections          |
| File           | `Documentations MD/recycle-bin.md`      |
| Branch         | jay/features/dealer-admin-latest-updates |
| Owner          | Jay                                      |
| Status         | Done; merged to main |
| Created        | 2026-12-29                              |
| Last updated   | 2027-01-01 |

## Summary

Orders, Payments and Dealer orders have a Delete button. A deleted row leaves the admin's list and goes to its own
section of the Recycle bin, where it can be restored until its last day.

## Why

Jay wants clean admin lists without losing data: "delete feature is only for ui removal … data is there in database".

## Scope

Included: Delete on the three lists (and a dealer's own Orders tab), four bin sections (Products, Orders, Payments,
Dealer orders), Restore, day-wise removal with the same number of days for every section.

Not included: deleting anything in the order or payment tables or in Odoo. Customers and dealers still see their
orders. Analytics still counts them. The Payments number cards and the Overview order count leave deleted rows out.

## Implementation notes

- `supabase/migrations/20261229150000_admin_recycle_bin.sql` — a separate table of marks, so no trigger, email or Odoo
  sync on the real tables can fire. Rollback: `supabase/rollbacks/20261229_admin_recycle_bin_down.sql`.
- The hourly job `purge-product-history-bin` also sets `gone_at` here. The row then leaves the bin page and stays hidden.
- `admin_payments_list` and `admin_payments_kpis` were rebuilt from the LIVE definitions of 2026-12-29 (newer than the
  older migrations in this repo) plus the filter. The list also uses the order's name when a guest has no profile.
- `src/admin/services/recycleBin.ts`, `src/admin/components/BinDelete.tsx` — the calls, the button and the red message.
- `src/admin/pages/recycle-bin/RecycleBin.tsx` — sections; `?section=order|payment|dealer_order` opens one.
- `supabase/functions/_shared/dealer/*` — `listOrders({ forAdminList: true })` reads the `admin_dealer_orders` view.

## Interfaces / data

- Table `admin_recycle_bin(kind, item_id, deleted_at, deleted_by, gone_at)`: read by owner, admin and support; written
  only through the functions below.
- Views `admin_orders`, `admin_dealer_orders`. They use `o.*`: recreate them after adding a column to the base table.
- `admin_bin_delete`, `admin_bin_restore`, `admin_bin_list`: owner and admin only; delete and restore are written to
  the activity log.
- Refused: a dealer order still waiting for accept or reject, and a paid payment that is not in Odoo yet.

## Dependencies

`20261229090000` (days setting) and `20261229120000` (hourly job).

## Testing / verification

- The whole migration was run live inside a transaction that was not saved: hide, count, delete twice, restore, last
  day, and a non-admin being refused.
- Tests in `ProductBrowser.test.tsx` and `engine.completion.test.ts` (the dealer still sees a deleted order).
- Pages viewed with sample data at 1280, 1580 and phone width. Not tried signed in on the real admin.

## Known issues / follow-ups

To bring back a row after its last day, remove its line from `admin_recycle_bin` in the database.

## No blink on Delete (2026-12-29)

`useHiddenRows` (`BinDelete.tsx`) takes the row off the screen at once and brings it back if the server refuses.
`useApi().refresh` and `useListLoad().begin(remembered, quiet)` reload without a loader or fading. `FloatingNotice`
shows the message over the page, so nothing moves. Used by Orders, Payments, Dealer orders, product History, the Recycle
bin and the Dealers list.

## Services and their enquiries (2027-01-01)

Jay asked that a deleted service goes to the bin and that its enquiries are deleted with it. Before this, deleting a
service removed it for good and left its enquiries in the list.

- `supabase/migrations/20270101090000_services_recycle_bin.sql`: `deleted_at` on `services` and `service_enquiries`.
  The access rules hide such rows from the website and the admin lists, so the pages need no filter of their own.
  Rollback: `supabase/rollbacks/20270101_services_recycle_bin_down.sql`.
- `admin_bin_delete('service', id)` marks the service and all its enquiries. `admin_bin_restore('service', id)` brings
  back both. An enquiry can also be restored alone. Nobody can delete a `services` row from the website any more.
- Two new sections, Services and Service enquiries, with the same number of days as the rest. After the last day the
  rows leave the page; they stay in the database.
- The migration also put enquiries whose service was already deleted for good into the bin.
- `service-enquiry` refuses an enquiry for a deleted service.
- A deleted service keeps its web address. A new service with the same name gets a slightly longer one.
- Verified: a live rehearsal that was not saved (delete, delete twice, restore, edit, visitor refused, last day, and the
  rollback script); automated tests; the real pages with sample data at 1280 and 375 px. Not tried signed in on the
  live admin.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-29 | Claude | Initial version. Migration applied, `admin-dealers` deployed, pages local only. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
| 2026-12-29 | Claude | Delete and Restore no longer blink: the row goes at once, the list reloads without fading, the message floats. Local only. |
| 2026-12-29 | Claude | Pushed to `jay/features/dealer-admin-latest-updates` and merged to `main`. |
| 2027-01-01 | Claude | Deleted services and their enquiries go to the bin. Migration applied, `service-enquiry` deployed, merged to `main`. |
