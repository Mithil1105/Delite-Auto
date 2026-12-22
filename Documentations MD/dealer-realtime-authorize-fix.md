# Dealer/admin Realtime push: fix for "Live updates paused — reconnecting…"

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Dealer portal Realtime authorization fix |
| File           | `Documentations MD/dealer-realtime-authorize-fix.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` |
| Owner          | Claude                                  |
| Status         | **Done — fix applied directly to the production database.** |
| Created        | 2026-12-07                              |
| Last updated   | 2026-12-12 |

## Summary

Since the order-tracking Realtime push landed (`20261207110000_dealer_portal_order_tracking.sql`),
neither the dealer-side `dealer-orders:{dealerId}` channel nor the admin-side
`admin-dealer-orders` channel ever actually reached `SUBSCRIBED`. The dealer portal's order page
permanently showed "Live updates paused — reconnecting…" and never picked up admin changes
(accept/reject, tracking updates) without a manual page refresh.

## Why

Confirmed directly from the production project's `realtime` service logs (`supabase logs --remote
--service realtime`), not guesswork. Every subscribe attempt on either private channel failed with:

```
RlsPolicyError: permission denied for table dealer_users
hint: Grant the required privileges to the current role with: GRANT SELECT ON public.dealer_users TO authenticated;
```

Root cause: the dealer-channel RLS policy's qual does a bare subquery against
`public.dealer_users` to resolve the signed-in user's own dealer id:

```sql
realtime.topic() = 'dealer-orders:' || (
  select du.dealer_id::text from public.dealer_users du where du.auth_user_id = auth.uid() limit 1
)
```

`dealer_users` has RLS enabled but **zero grants or policies for the `authenticated` role** — by
design, it's normally only read via the service-role key inside Edge Functions. Postgres combines
*all* permissive RLS policies on a table with OR, so evaluating the combined predicate for
`realtime.messages` requires executing that subquery on **every** subscribe attempt, for **every**
topic — including the unrelated admin `admin-dealer-orders` topic, whose own policy
(`private.has_admin_role(...)`) never touches `dealer_users` at all. That's why both channels
failed identically, not just the dealer one.

## Scope

**In scope:** the two private-channel RLS policies on `realtime.messages` (`dealer-orders:{id}` and
`admin-dealer-orders`), specifically how the dealer one resolves "whose channel is this".

**Not in scope:** the publish side (`SupabaseRealtime`/`notifyRealtime` in
`supabase/functions/_shared/dealer/deps.ts` and `engine.ts`) — already correct, never the problem.
The frontend subscribe hook (`src/dealer/lib/realtime.ts`) — already correct; it was retrying
exactly as designed, just always against a policy that could never succeed.

## Implementation notes

- New migration: `supabase/migrations/20261207160000_dealer_realtime_authorize_fix.sql`.
- Adds `private.current_dealer_id()` — a `SECURITY DEFINER` SQL function, `stable`, empty
  `search_path` (fully-qualified refs only) — the exact same pattern the admin policy already uses
  (`private.has_admin_role`, also `SECURITY DEFINER`). Running as the function owner's privileges
  means the `authenticated` role never needs a direct grant on `dealer_users` at all — no new access
  surface is introduced anywhere; the function still only ever resolves the **calling** user's own
  `dealer_id` (`auth_user_id = auth.uid()`, same scoping as before).
- Replaces the dealer-channel policy's qual to call that function instead of the bare subquery.
- Rollback: `supabase/rollbacks/20261207_dealer_realtime_authorize_fix_down.sql` (restores the
  original bare-subquery policy text and drops the new function — reverts to
  `20261207110000`'s exact prior state, bug included, for symmetry with how every other rollback
  file in this project works).

## Interfaces / data

No API, type, or payload changes. Only the internal RLS evaluation changes — clients still
subscribe to `dealer-orders:{dealerId}` / `admin-dealer-orders` exactly as before
(`src/dealer/lib/realtime.ts`).

## Dependencies

None new. Builds directly on `20261207110000_dealer_portal_order_tracking.sql`'s policies/topics.

## Testing / verification

- **Applied directly to the linked production project** (`delite-auto`,
  `zafjmlwbolgdattfdgch`) via `supabase db query --remote --file <migration>` — the user explicitly
  approved this live change first, after being shown the diagnosis and the exact SQL.
  (`supabase db push --remote` itself was blocked by an **unrelated** pre-existing migration-ledger
  drift — see Known issues below — so the migration's SQL was applied directly instead; the file
  still lives in `supabase/migrations/` as the source of truth and should be reconciled into the
  ledger the next time that drift is resolved.)
- Verified post-apply via read-only queries: the new policy's `qual` now reads
  `private.current_dealer_id()`; the function exists and is `SECURITY DEFINER`; `EXECUTE` privilege
  on it is granted to `authenticated`.
- Verified via the `realtime` service's own error logs: the exact same `RlsPolicyError` /
  `permission denied for table dealer_users` pattern was reproducing every few seconds for both the
  dealer channel (sub `8b1158e6-…`) and the admin channel (sub `142d5385-…`) right up to
  **14:19:54 UTC**; a fresh check at **14:22:12+ UTC** (confirmed against `select now()` on the
  database itself) showed **zero** realtime errors of any kind in the 2+ minutes since — a strong
  signal both channels are now reaching `SUBSCRIBED` instead of erroring in a retry loop.
- Not independently re-verified by clicking through the actual browser UI in this session (no
  dealer/admin credentials available here) — the user was asked to refresh their already-open
  dealer portal tab to confirm the "Live updates paused" banner clears.

## Known issues / follow-ups

- **Pre-existing, unrelated migration-ledger drift**, discovered while diagnosing this (not caused
  by this fix): `supabase migration list --remote` shows two migrations applied on the remote
  database with no matching local file (`20261026100000`, `20261026110000`). The ledger also lists
  `20261207130100`, `20261207140100`, and `20261207160000` as local-only; `20261207140100` and
  `20261207160000` were applied directly to production but not reconciled into the ledger, while
  `20261207130100` remains unapplied pending admin MFA enrollment. This is why
  `supabase db push --remote` refuses to run (`DbPushMissingLocalError`) and why this fix had to be
  applied via a direct `db query --file` instead of the normal `db push` flow. **Not touched or
  investigated further here** — deliberately out of scope for an urgent live bug fix; worth a
  dedicated pass to reconcile the ledger (repair the remote-only entries and mark directly-applied
  migrations appropriately before anyone next runs a normal `db push`).

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-07 | Claude | Initial version — diagnosed and fixed the dealer/admin Realtime "permission denied for table dealer_users" authorization bug; applied directly to production with user approval. |
| 2026-12-07 | Codex  | Updated branch metadata after the feature branch was renamed; no Realtime implementation or production configuration changed in this documentation update. |
| 2026-12-08 | Claude | Recorded migration 20261207160000 as applied in the Supabase migration ledger (no SQL run). Redeployed all 35 Edge Functions. |
| 2026-12-12 | Claude | Added the missing row in index.md. |
