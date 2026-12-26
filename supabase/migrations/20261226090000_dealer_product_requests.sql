-- Products a dealer offers to sell on Delite: sent from the dealer portal, approved in the admin panel, and
-- only then created in Odoo. Additive only. Apply BEFORE deploying admin-dealers and dealer-portal.
-- See Documentations MD/dealer-product-requests.md.
create table public.dealer_product_requests (
  id uuid primary key default gen_random_uuid(),
  request_number bigint generated always as identity,
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  -- 'publishing' = an admin approved it and the product is being created in Odoo right now.
  status text not null default 'pending' check (status in ('pending', 'changes_needed', 'rejected', 'publishing', 'approved')),
  name text not null check (char_length(name) <= 150),
  description text not null check (char_length(description) <= 4000),
  sku text check (char_length(sku) <= 60),
  barcode text check (char_length(barcode) <= 20),
  vehicle text not null check (vehicle in ('car', 'bike', 'both')),
  brand_id integer,
  brand_name text check (char_length(brand_name) <= 80),
  type_id integer,
  type_name text check (char_length(type_name) <= 80),
  fits text check (char_length(fits) <= 500),
  dealer_price_paise bigint not null check (dealer_price_paise > 0),
  gst_rate integer not null check (gst_rate in (0, 5, 12, 18, 28, 40)),
  hsn_code text check (hsn_code ~ '^[0-9]{4,8}$'),
  quantity integer not null check (quantity > 0),
  weight_grams integer check (weight_grams > 0),
  photos text[] not null check (cardinality(photos) between 1 and 6),
  selling_price_paise bigint check (selling_price_paise > 0),
  admin_note text check (char_length(admin_note) <= 1000),
  odoo_template_id integer,
  published boolean not null default false,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index dealer_product_requests_dealer_idx on public.dealer_product_requests (dealer_id, created_at desc);
create index dealer_product_requests_status_idx on public.dealer_product_requests (status, created_at);

-- Same lock-down as the other dealer tables: no policies, only the service role (the Edge Functions) reads or writes.
alter table public.dealer_product_requests enable row level security;
revoke all on public.dealer_product_requests from anon, authenticated;

-- Private: photos of a product nobody has approved are never public. Shown through short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dealer-product-photos', 'dealer-product-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
