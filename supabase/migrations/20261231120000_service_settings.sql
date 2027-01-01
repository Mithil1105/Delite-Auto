-- The WhatsApp number that service enquiries open a chat with, set in Admin -> Services. One row only.
-- See Documentations MD/services-and-enquiries.md. Rollback: supabase/rollbacks/20261231_service_settings_down.sql.

create table public.service_settings (
  id         boolean primary key default true check (id),
  whatsapp   text not null default '+918511090909' check (whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now()
);
insert into public.service_settings default values;

alter table public.service_settings enable row level security;
revoke all on public.service_settings from anon, authenticated;
grant select on public.service_settings to anon, authenticated;
grant update (whatsapp, updated_at) on public.service_settings to authenticated;

create policy "service_settings_select_public" on public.service_settings for select to anon, authenticated using (true);
create policy "service_settings_update_admin" on public.service_settings for update to authenticated
  using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])))
  with check ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));
