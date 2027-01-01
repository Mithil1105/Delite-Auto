-- Deleted services, and their enquiries, go to the admin's recycle bin. Nothing is removed from the database: the row
-- gets a deleted_at, and the access rules then hide it from the website and from the admin's lists.
-- See Documentations MD/recycle-bin.md. Rollback: supabase/rollbacks/20270101_services_recycle_bin_down.sql

alter table public.services add column deleted_at timestamptz;
alter table public.service_enquiries add column deleted_at timestamptz;

alter policy "services_select_public" on public.services using (visible and deleted_at is null);
alter policy "services_select_admin" on public.services using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])) and deleted_at is null);
alter policy "services_update_admin" on public.services using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])) and deleted_at is null) with check ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])) and deleted_at is null);
alter policy "service_enquiries_select_admin" on public.service_enquiries using ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])) and deleted_at is null);
alter policy "service_enquiries_update_admin" on public.service_enquiries using ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])) and deleted_at is null) with check ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])) and deleted_at is null);

-- A service can't be deleted for good from the website any more.
drop policy "services_delete_admin" on public.services;
revoke delete on public.services from authenticated;

alter table public.admin_recycle_bin drop constraint admin_recycle_bin_kind_check;
alter table public.admin_recycle_bin add constraint admin_recycle_bin_kind_check
  check (kind in ('order', 'payment', 'dealer_order', 'service', 'service_enquiry'));

create or replace function public.admin_bin_delete(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_found boolean;
  v_wait boolean := false;
  v_name text;
begin
  perform private.analytics_require(array['owner', 'admin']);
  if p_kind = 'order' then
    select true into v_found from public.orders where id = p_id;
  elsif p_kind = 'payment' then
    select true, status = 'paid' and odoo_sync_pending into v_found, v_wait from public.payment_attempts where id = p_id;
    if v_wait then raise exception 'This payment is not in Odoo yet. Press Retry first' using errcode = 'P0001'; end if;
  elsif p_kind = 'dealer_order' then
    select true, status::text in ('pending_sync', 'quotation') into v_found, v_wait from public.dealer_orders where id = p_id;
    if v_wait then raise exception 'Accept or reject this order first' using errcode = 'P0001'; end if;
  elsif p_kind = 'service' then
    update public.services set deleted_at = now() where id = p_id and deleted_at is null returning true, name into v_found, v_name;
    -- Its enquiries go with it.
    with gone as (
      update public.service_enquiries set deleted_at = now() where service_id = p_id and deleted_at is null returning id
    )
    insert into public.admin_recycle_bin (kind, item_id, deleted_by) select 'service_enquiry', id, auth.uid() from gone;
  end if;
  if v_found is not true then raise exception 'This was not found. Refresh the page' using errcode = 'P0001'; end if;
  insert into public.admin_recycle_bin (kind, item_id, deleted_by) values (p_kind, p_id, auth.uid()) on conflict do nothing;
  if not found then raise exception 'This was already deleted. Refresh the page' using errcode = 'P0001'; end if;
  insert into public.admin_activity_log (actor_id, action, target_type, target_id, metadata)
  values (auth.uid(), p_kind || '.deleted', p_kind, p_id::text, case when v_name is not null then jsonb_build_object('name', v_name) end);
end;
$$;

create or replace function public.admin_bin_restore(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  perform private.analytics_require(array['owner', 'admin']);
  delete from public.admin_recycle_bin b using public.dealer_product_bin_settings s
  where b.kind = p_kind and b.item_id = p_id and b.gone_at is null and b.deleted_at > now() - make_interval(hours => 24 * s.keep_days);
  if not found then raise exception 'This is not in the recycle bin any more' using errcode = 'P0001'; end if;
  if p_kind = 'service' then
    update public.services set deleted_at = null where id = p_id returning name into v_name;
    -- The enquiries that are still in the bin come back with it.
    with back as (
      delete from public.admin_recycle_bin b using public.service_enquiries e
      where b.kind = 'service_enquiry' and b.gone_at is null and e.id = b.item_id and e.service_id = p_id
      returning b.item_id
    )
    update public.service_enquiries e set deleted_at = null from back where e.id = back.item_id;
  elsif p_kind = 'service_enquiry' then
    update public.service_enquiries set deleted_at = null where id = p_id returning name into v_name;
  end if;
  insert into public.admin_activity_log (actor_id, action, target_type, target_id, metadata)
  values (auth.uid(), p_kind || '.restored', p_kind, p_id::text, case when p_kind = 'service' then jsonb_build_object('name', v_name) end);
end;
$$;

create or replace function public.admin_bin_list(p_kind text, p_limit integer default 10, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_days integer;
  v_rows jsonb;
  v_counts jsonb;
begin
  perform private.analytics_require(array['owner', 'admin']);
  select keep_days into v_days from public.dealer_product_bin_settings;
  select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) into v_counts from (
    select kind, count(*) as n from public.admin_recycle_bin
    where gone_at is null and deleted_at > now() - make_interval(hours => 24 * v_days) group by kind
  ) c;
  select coalesce(jsonb_agg(to_jsonb(r) order by r."deletedAt" desc, r.id), '[]'::jsonb) into v_rows from (
    select b.item_id as id, b.deleted_at as "deletedAt", b.deleted_at + make_interval(hours => 24 * v_days) as "goneAt", who.full_name as "deletedBy",
      coalesce(s.name, e.name, o.odoo_order_name, d.order_number, po.odoo_order_name, case when b.kind = 'payment' then 'No order' else left(b.item_id::text, 8) end) as title,
      coalesce(s.category, e.phone, o.shipping_name, dl.display_name, nullif(pp.full_name, ''), po.shipping_name, pu.email) as customer,
      coalesce(s.price, o.subtotal, d.total_paise / 100.0, p.amount) as amount,
      coalesce(o.payment_method::text, p.payment_method::text) as method,
      coalesce(e.status::text, o.payment_status::text, p.status::text, case when d.rejection_reason is not null then 'rejected' else d.status::text end) as status,
      coalesce(s.created_at, e.created_at, o.created_at, d.created_at, p.created_at) as "createdAt",
      s.price_from as "priceFrom", s.images[1] as image, e.service_name as service, e.option as choice,
      case when b.kind = 'service' then (
        select count(*) from public.service_enquiries se join public.admin_recycle_bin sb on sb.kind = 'service_enquiry' and sb.item_id = se.id
        where se.service_id = b.item_id and sb.gone_at is null
      ) end as enquiries
    from public.admin_recycle_bin b
    left join public.services s on b.kind = 'service' and s.id = b.item_id
    left join public.service_enquiries e on b.kind = 'service_enquiry' and e.id = b.item_id
    left join public.orders o on b.kind = 'order' and o.id = b.item_id
    left join public.dealer_orders d on b.kind = 'dealer_order' and d.id = b.item_id
    left join public.dealers dl on dl.id = d.dealer_id
    left join public.payment_attempts p on b.kind = 'payment' and p.id = b.item_id
    left join public.orders po on po.id = p.order_id
    left join public.profiles pp on pp.id = p.user_id
    left join auth.users pu on pu.id = p.user_id
    left join public.profiles who on who.id = b.deleted_by
    where b.kind = p_kind and b.gone_at is null and b.deleted_at > now() - make_interval(hours => 24 * v_days)
    order by b.deleted_at desc, b.item_id
    limit least(greatest(p_limit, 0), 50) offset greatest(p_offset, 0)
  ) r;
  return jsonb_build_object('rows', v_rows, 'total', coalesce((v_counts ->> p_kind)::integer, 0), 'days', v_days, 'counts', v_counts);
end;
$$;

-- Enquiries whose service was deleted for good before today.
with gone as (
  update public.service_enquiries set deleted_at = now() where service_id is null and deleted_at is null returning id
)
insert into public.admin_recycle_bin (kind, item_id) select 'service_enquiry', id from gone;
