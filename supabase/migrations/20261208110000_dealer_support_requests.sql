-- Dealer support requests: raised on the dealer portal's Support page, answered in the admin panel.
-- Additive only. Apply BEFORE deploying admin-dealers and dealer-portal.
-- See Documentations MD/dealer-support-requests.md.
create type public.dealer_support_priority as enum ('low', 'normal', 'high', 'urgent'); -- order matters: used for sorting

create table public.dealer_support_requests (
  id uuid primary key default gen_random_uuid(),
  request_number bigint generated always as identity,
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  contact text not null check (char_length(contact) <= 200),
  category text not null check (category in ('order', 'delivery', 'product', 'pricing', 'payment', 'account', 'other')),
  priority public.dealer_support_priority not null default 'normal',
  subject text not null check (char_length(subject) <= 120),
  description text not null check (char_length(description) <= 4000),
  order_number text check (order_number is null or char_length(order_number) <= 40),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  reply text check (reply is null or char_length(reply) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index dealer_support_requests_dealer_idx on public.dealer_support_requests (dealer_id, created_at desc);
create index dealer_support_requests_status_idx on public.dealer_support_requests (status, priority desc);

-- Same lock-down as the other dealer tables: no policies, only the service role (the Edge Functions) reads or writes.
alter table public.dealer_support_requests enable row level security;
revoke all on public.dealer_support_requests from anon, authenticated;
