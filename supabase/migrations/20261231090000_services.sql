-- Services: added by the owner in Admin -> Services, shown on the website like products. A customer can't buy a
-- service; they send an enquiry, which the admin reads in Admin -> Services -> Enquiries.
-- See Documentations MD/services-and-enquiries.md. Rollback: supabase/rollbacks/20261231_services_down.sql.

create table public.services (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  name          text not null check (length(btrim(name)) between 1 and 150),
  category      text check (category is null or length(category) <= 60),
  price         numeric(12, 2) check (price is null or price > 0),
  price_from    boolean not null default false,
  description   text not null default '' check (length(description) <= 5000),
  images        text[] not null default '{}' check (cardinality(images) <= 8),
  details       jsonb not null default '[]'::jsonb check (jsonb_typeof(details) = 'array' and length(details::text) <= 8000),
  options_label text check (options_label is null or length(options_label) <= 60),
  options       text[] not null default '{}' check (cardinality(options) <= 40),
  visible       boolean not null default true,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.services enable row level security;
revoke all on public.services from anon, authenticated;
grant select on public.services to anon, authenticated;
grant insert, update, delete on public.services to authenticated;

create policy "services_select_public" on public.services for select to anon, authenticated using (visible);
create policy "services_select_admin" on public.services for select to authenticated
  using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));
create policy "services_insert_admin" on public.services for insert to authenticated
  with check ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));
create policy "services_update_admin" on public.services for update to authenticated
  using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])))
  with check ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));
create policy "services_delete_admin" on public.services for delete to authenticated
  using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));

-- The service's name is copied in, so an enquiry stays readable after the service is renamed or deleted.
create table public.service_enquiries (
  id           uuid primary key default gen_random_uuid(),
  service_id   uuid references public.services (id) on delete set null,
  service_name text not null,
  option       text,
  user_id      uuid references auth.users (id) on delete set null,
  name         text not null,
  phone        text not null,
  email        text,
  vehicle      text,
  message      text,
  status       public.contact_enquiry_status not null default 'new',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index service_enquiries_status_idx on public.service_enquiries (status, created_at desc);
create index service_enquiries_service_idx on public.service_enquiries (service_id);
create index service_enquiries_user_idx on public.service_enquiries (user_id);

-- Written only by the `service-enquiry` function (rate-limited). An admin can read, and change the status and nothing else.
alter table public.service_enquiries enable row level security;
revoke all on public.service_enquiries from anon, authenticated;
grant select on public.service_enquiries to authenticated;
grant update (status, updated_at) on public.service_enquiries to authenticated;

create policy "service_enquiries_select_admin" on public.service_enquiries for select to authenticated
  using ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])));
create policy "service_enquiries_update_admin" on public.service_enquiries for update to authenticated
  using ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])))
  with check ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])));
