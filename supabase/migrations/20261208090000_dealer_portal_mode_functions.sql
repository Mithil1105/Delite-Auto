-- The dealer portal rollout mode lives in private.app_config, which the REST API does not expose, so
-- the Edge Functions could neither read it (always fell back to 'pilot') nor save it. These
-- service-role-only functions are the way in. See Documentations MD/dealer-portal-rollout-and-search.md.
create or replace function public.dealer_portal_mode()
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select value from private.app_config where key = 'dealer_portal_mode';
$$;
revoke execute on function public.dealer_portal_mode() from public, anon, authenticated;
grant execute on function public.dealer_portal_mode() to service_role;

create or replace function public.set_dealer_portal_mode(new_mode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new_mode is null or new_mode not in ('off', 'pilot', 'on') then
    raise exception 'invalid dealer portal mode';
  end if;
  insert into private.app_config (key, value, updated_at)
  values ('dealer_portal_mode', new_mode, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
end;
$$;
revoke execute on function public.set_dealer_portal_mode(text) from public, anon, authenticated;
grant execute on function public.set_dealer_portal_mode(text) to service_role;
