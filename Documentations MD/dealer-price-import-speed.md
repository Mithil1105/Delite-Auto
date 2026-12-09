# Price import fails on large files (root cause and fix)

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Fast, all-or-nothing dealer price import |
| File           | `Documentations MD/dealer-price-import-speed.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done and live (database function applied, `admin-dealers` and `dealer-portal` deployed 2026-12-09); website not published, code not committed |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-09 |

## Summary

Importing 422 rows ended with "Couldn't reach the server" and left the import half done, because the server
saved the draft prices one row at a time (about 0.6 s per row) and was stopped before it finished. A whole
file, and every other bulk price change, is now saved in **one database call, all or nothing**.

## Why

Jay's request (2026-12-08): find the root cause, then make an import finish "within seconds" however large
the file is.

### What the database showed (dealer "Testing", TES-3818, read-only check on 2026-12-08)

| Measure | Value |
|---|---|
| Rows in the file | 422 |
| Products assigned | 422 (all saved, live immediately) |
| Draft prices saved | 183 |
| Time spent saving those 183 | 110.5 s, **607 ms per row** |
| `price.imported` activity entry | none, so the server never reached the end |

### Root cause

1. **One row at a time.** `prices.importCommit` looped over the rows and called `saveDraft` for each, which
   made 3 database calls in sequence (4 when it replaced a draft).
2. **Each row re-read the whole list.** `saveDraft` called `listAccess`, which returns every assigned
   product, to check one product. The work grew with the square of the row count.
3. **Far from the database.** `prices.importCommit` runs near the caller (Mumbai, because it needs Odoo)
   while the database is in Tokyo, so every call crossed that gap.

The error text was misleading: any failure with no readable reply showed "Couldn't reach the server — check
your connection". **Not confirmed:** which server limit stopped the function (processor time or running
time); the fix removes both causes.

## Scope

Included:
- One database function that saves assignments, MOQ changes and draft prices together.
- Import, Save draft, Bulk pricing, Copy from another dealer, Bulk adjust and "apply to variants" all use it.
- Large reads are paged, so dealers with more than 1,000 products or prices are not cut off.
- File limit raised from 2,000 to 10,000 rows (5,000,000 characters; 5 MB CSV, 10 MB Excel in the browser).
- Import window: a chosen file shows as its name and row count, the preview draws 200 rows (errors first),
  "Saving N rows…" shows while it works, and a server that stops now says so honestly.

Not included: a background job for files beyond 10,000 rows; Publish (it already uses one database call,
`dealer_apply_price_plan`); the three old checkout tests that already failed.

## Implementation notes

- File: `supabase/migrations/20261209100000_dealer_save_draft_batch.sql` (+ rollback in `supabase/rollbacks/`) —
  `dealer_save_draft_batch(dealer, access[], drafts[])`: upserts access rows, replaces the dealer's earlier
  drafts for the same product and tier, inserts the new drafts, returns their ids. One transaction. Server
  role only (anon and signed-in users cannot run it).
- File: `supabase/functions/_shared/dealer/engine.ts` — new `saveDraftsTogether` (checks every row first,
  later duplicates win, optional per-row "draft saved" activity in one insert). `resolveImportContext`
  replaces `resolveImport`: it looks products and prices up through Maps and hands back what it read, so
  the commit does not re-read the products or ask Odoo twice. A product with several quantity tiers is
  assigned once. Row errors name the line.
- File: `supabaseRepo.ts` — `readAllRows` pages `listAccess` and `listRules` (1,000 per page, exact count, fixed
  order; works whatever "Max rows" is set to). New `saveDraftBatch` and `appendAuditBatch`.
- File: `ports.ts`, `memory.ts` — the new repo methods and an all-or-nothing in-memory version.
- File: `csv.ts` — `PRICE_CSV_MAX_ROWS` 10,000, `PRICE_CSV_MAX_CHARS`.
- File: `src/admin/pages/dealers/DealerCatalog.tsx` — import window changes above; Save draft sends 500 per request.
- File: `src/dealer/lib/transport.ts` — "took too long" message for 5xx with no readable reply.

Rule for future work: never loop `insertRule` or `saveDraft` for more than a couple of rows.

## Interfaces / data

- New database function `public.dealer_save_draft_batch(uuid, jsonb, jsonb) returns jsonb`.
- `DealerRepo.saveDraftBatch` and `DealerRepo.appendAuditBatch` (ports).
- `prices.saveDrafts` accepts up to 500 items (was 100). Request and response of `prices.importCommit`
  are unchanged.

## Dependencies

Applied with `supabase db query -f` and `migration repair`, not `db push` (`20261207130100_require_admin_mfa.sql`
is deliberately held back).

## Testing / verification

- 16 new automated tests: `engine.import.test.ts` (the number of database calls is the same for 600 rows as
  for 20; saves nothing on errors; replaces drafts, keeps published prices; tiers; 10,000-row limit; one
  activity entry; Save draft, Bulk adjust and Copy use one call), `supabaseRepo.test.ts` (2,500 rows read in
  3 pages; works with a lower row cap; one call per batch), `ImportModal.test.tsx` (200 rows drawn, "Saving…",
  file chip), `transport.test.ts` (error messages). Whole suite: 3 failures, the same 3 old checkout tests.
- `tsc -b`, server type check and `npm run build` pass.
- Live database timing on the "Testing" dealer, each rolled back (nothing kept): **422 rows in 89 ms, 10,000
  rows in 426 ms**; a second 422-row save replaced the first, giving 422 drafts, not 844.
- Not measured: the Odoo product lookup, and the whole click-to-finish time in the browser (needs an admin
  sign-in). Test with `test-data/dealer-price-import-test.csv` on "Testing" and note the time.

## Known issues / follow-ups

- The "Testing" dealer still has the 422 assigned products and 183 made-up draft prices from the failed run.
  Importing the file again replaces those drafts.
- Beyond 10,000 rows a background job would be needed.
- Preview and Import each look the products up in Odoo (the second look is deliberate: the server never
  trusts what the browser previewed).

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-08 | Claude | Root cause and fix plan. No code changed. |
| 2026-12-09 | Claude | Built and deployed the fix; database function applied; tests and live timing added. Not committed or pushed. |
