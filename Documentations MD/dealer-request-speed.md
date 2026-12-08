# Faster dealer and admin dealer requests

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Faster dealer and admin dealer requests |
| File           | `Documentations MD/dealer-request-speed.md` |
| Branch         | main |
| Owner          | Jay |
| Status         | Done (server deployed; website change local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Database-only requests now run in the same region as the database, and the admin price grid no
longer waits for Odoo before showing its rows.

## Why

Owner report: the dealer "Catalogue & Pricing" screen sat on loading skeletons for a long time.
Function logs showed requests of 1.7 to 10.7 seconds. The database is in Tokyo
(`ap-northeast-1`) while the functions ran in Mumbai (`ap-south-1`), so each of the several
queries per request crossed that distance. The grid also waited for several Odoo calls.

## Scope

Included: `admin-dealers` and `dealer-portal` requests, and the admin price grid.
Not included: storefront functions, moving the database, caching Odoo data on the server.

## Implementation notes

- File: `src/dealer/lib/transport.ts` — `functionPath()` adds
  `?forceFunctionRegion=ap-northeast-1` to database-only actions. Actions that call Odoo
  (`ODOO_ACTION`) keep the default region, because Odoo answers much faster from Mumbai.
  The query parameter is used instead of the `region` option so no extra CORS header is needed.
- File: `src/admin/pages/dealers/DealerCatalog.tsx` — requests the grid with `live: false`
  (database only) and, in parallel, the full version; Odoo's public price and availability are
  merged into the rows when they arrive.
- File: `supabase/functions/_shared/dealer/engine.ts` — `catalog.get` accepts `live: false`.
- File: `supabase/functions/_shared/dealer/odooPort.ts` — stock fields are no longer read while
  `STORE_INVENTORY_TRACKED` is false.
- File: `supabase/functions/_shared/auth/requireAdmin.ts` — role and MFA-policy lookups run
  together. Only functions redeployed after this change pick it up.

## Interfaces / data

`admin-dealers` → `catalog.get { ..., live?: boolean }`. With `live: false`, `publicPricePaise`
and `availableInOdoo` are `null`. Default is unchanged.

## Dependencies

The region in `transport.ts` must match the database's region.

## Testing / verification

- `transport.test.ts` (routing) and a `live: false` case in `engine.e2e.test.ts`.
- `tsc -b` passes; `vitest run supabase/functions/_shared src`: 327 pass, 4 fail (3 older
  checkout handoff tests, 1 unclassified `dealers.whatsappAccessLink` from a parallel change).
- Both functions deployed. Warm unauthenticated calls measured from India: about 0.3 to 0.4 s
  in `ap-northeast-1`; `admin-dealers` took 0.5 to 0.7 s in `ap-south-1`.
- Not verified: timing of the signed-in admin screen.

## Known issues / follow-ups

- The first request after a quiet period still takes 2 to 4 s while the function starts.
- A new Odoo-backed action must be added to `ODOO_ACTION`, or it runs far from Odoo.
- If the Tokyo function region has an outage, forced requests do not fall back to another.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
