-- Dealer orders: pay online with Razorpay from the order page. See Documentations MD/dealer-online-payment.md.
-- Additive only. Rollback: supabase/rollbacks/20261230_dealer_order_online_payment_down.sql
--
-- 1. dealer_orders gets the facts the admin must see about a payment: how it was received, how much and the
--    reference (Razorpay payment id). payment_received_at / payment_received_by stay as they were.
-- 2. dealer_order_payments keeps every online attempt (started, paid, failed), so a payment that is paid at
--    Razorpay can always be traced to its order, even if the browser closed before the order was updated.

alter table public.dealer_orders
  add column if not exists payment_method text check (payment_method in ('razorpay', 'manual')),
  add column if not exists payment_amount_paise bigint check (payment_amount_paise is null or payment_amount_paise >= 0),
  add column if not exists payment_reference text;

create table if not exists public.dealer_order_payments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete restrict,
  dealer_order_id uuid not null references public.dealer_orders (id) on delete restrict,
  -- The amount is fixed here, on the server, from the order total: the browser never sets what is charged.
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR',
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  -- created: the dealer opened the payment window. paid: money received and the order unlocked.
  -- failed: Razorpay said the attempt failed (the dealer can try again). paid_duplicate: money received, but the
  -- order was already paid (marked by hand, or paid twice) - needs a refund by Delite in Razorpay.
  status text not null default 'created' check (status in ('created', 'paid', 'failed', 'paid_duplicate')),
  method text,
  failure_reason text,
  started_by uuid references auth.users (id) on delete set null,
  paid_via text check (paid_via in ('browser', 'webhook')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dealer_order_payments_order_idx on public.dealer_order_payments (dealer_order_id, created_at desc);

-- Same lock-down as every other dealer table: only the service role (the Edge Functions) touches it.
alter table public.dealer_order_payments enable row level security;
revoke all on public.dealer_order_payments from anon, authenticated;

-- The admin order list reads this view. "select o.*" is expanded when the view is created, so it is created
-- again to carry the three new columns (they are appended at the end; nothing else about it changes).
create or replace view public.admin_dealer_orders with (security_invoker = true) as
  select o.* from public.dealer_orders o
  where not exists (select 1 from public.admin_recycle_bin b where b.kind = 'dealer_order' and b.item_id = o.id);
revoke all on public.admin_dealer_orders from anon, authenticated;
grant select on public.admin_dealer_orders to service_role;
