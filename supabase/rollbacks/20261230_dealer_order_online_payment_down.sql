-- Online dealer payments are switched off in the database. Payments already received stay on the orders
-- (payment_received_at is not touched); only the Razorpay details and the attempt history are dropped.
-- Take a copy of dealer_order_payments first if the Razorpay payment ids are still needed.
-- The view goes first (it lists the columns), then the columns, then the view again without them.
drop view if exists public.admin_dealer_orders;
drop table if exists public.dealer_order_payments;
alter table public.dealer_orders
  drop column if exists payment_method,
  drop column if exists payment_amount_paise,
  drop column if exists payment_reference;
create view public.admin_dealer_orders with (security_invoker = true) as
  select o.* from public.dealer_orders o
  where not exists (select 1 from public.admin_recycle_bin b where b.kind = 'dealer_order' and b.item_id = o.id);
revoke all on public.admin_dealer_orders from anon, authenticated;
grant select on public.admin_dealer_orders to service_role;
