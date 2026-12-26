alter table public.dealer_orders
  drop column if exists payment_received_at,
  drop column if exists payment_received_by;
