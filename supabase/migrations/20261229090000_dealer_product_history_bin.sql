-- Recycle bin for the admin's product history. It only decides what the admin's History shows: the activity log
-- itself is append-only and stays complete, and nothing changes for the dealer.
-- Rollback: supabase/rollbacks/20261229_dealer_product_history_bin_down.sql
create table public.dealer_product_history_bin (
  -- No foreign key: a product its dealer deleted keeps its history, but has no request any more.
  request_id uuid primary key,
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  -- Log entries up to this id are hidden from History.
  upto bigint not null,
  -- Entries up to this id left the bin for good and are not brought back by Restore.
  purged_upto bigint not null default 0,
  -- Null when the product is not in the bin now.
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null
);
alter table public.dealer_product_history_bin enable row level security;
revoke all on public.dealer_product_history_bin from anon, authenticated;

create table public.dealer_product_bin_settings (
  id boolean primary key default true check (id),
  keep_days integer not null default 30 check (keep_days between 1 and 365)
);
insert into public.dealer_product_bin_settings default values;
alter table public.dealer_product_bin_settings enable row level security;
revoke all on public.dealer_product_bin_settings from anon, authenticated;
