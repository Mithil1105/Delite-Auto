-- Fix: dealer portal Realtime push never actually worked — the dealer-side order-tracking page
-- showed a perpetual "Live updates paused — reconnecting…" banner and needed a manual refresh to
-- see admin changes (accept/reject/tracking updates), even though
-- 20261207110000_dealer_portal_order_tracking.sql's RLS policies and the publish side
-- (notifyRealtime in engine.ts) were both correct.
--
-- Root cause (confirmed via production `realtime` service logs): the "own dealer channel only"
-- policy's qual does a bare subquery against `public.dealer_users`:
--   realtime.topic() = 'dealer-orders:' || (select du.dealer_id::text from dealer_users du
--     where du.auth_user_id = auth.uid() limit 1)
-- `dealer_users` has RLS enabled but ZERO grants/policies for the `authenticated` role (by design —
-- it's normally only read via the service-role key inside Edge Functions). Postgres evaluates ALL
-- permissive policies on `realtime.messages` together (OR'd), so building that combined boolean
-- expression requires executing the dealer_users subquery for EVERY subscribe attempt, on EVERY
-- topic (including the admin "admin-dealer-orders" one) — and that always failed outright with
-- `permission denied for table dealer_users`, which realtime-js surfaces as a channel join error,
-- so BOTH dealer and admin private channels failed to ever reach SUBSCRIBED.
--
-- Fix: same pattern already used for the admin policy (`private.has_admin_role`, SECURITY DEFINER)
-- — move the dealer_users lookup into a SECURITY DEFINER helper so the policy itself needs no table
-- grant on dealer_users at all. Still only ever resolves the CALLING user's own dealer_id (same
-- `auth_user_id = auth.uid()` scoping as before) — no broader access is introduced anywhere.
--
-- Rollback: supabase/rollbacks/20261207_dealer_realtime_authorize_fix_down.sql

create or replace function private.current_dealer_id()
returns uuid
language sql
stable
security definer
set search_path to ''
as $$
  select du.dealer_id from public.dealer_users du where du.auth_user_id = (select auth.uid()) limit 1;
$$;

drop policy if exists "dealer order realtime: own dealer channel only" on realtime.messages;

create policy "dealer order realtime: own dealer channel only"
on realtime.messages
for select
to authenticated
using (
  realtime.topic() = 'dealer-orders:' || (select private.current_dealer_id()::text)
);
