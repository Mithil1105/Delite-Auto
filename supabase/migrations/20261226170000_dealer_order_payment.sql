-- Dealer orders: when Delite marked the payment as received. Until then, a newly confirmed order's
-- later stages stay locked. See Documentations MD/dealer-order-payment-lock.md.
-- Rollback: supabase/rollbacks/20261226_dealer_order_payment_down.sql
alter table public.dealer_orders
  add column if not exists payment_received_at timestamptz,
  add column if not exists payment_received_by uuid references auth.users(id);
