-- Back to deleting services for good. Deleted services come back hidden; deleted enquiries show in the list again.
update public.services set visible = false where deleted_at is not null;
delete from public.admin_recycle_bin where kind in ('service', 'service_enquiry');

alter policy "services_select_public" on public.services using (visible);
alter policy "services_select_admin" on public.services using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));
alter policy "services_update_admin" on public.services using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[]))) with check ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));
alter policy "service_enquiries_select_admin" on public.service_enquiries using ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])));
alter policy "service_enquiries_update_admin" on public.service_enquiries using ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[]))) with check ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])));

create policy "services_delete_admin" on public.services for delete to authenticated using ((select private.has_admin_role(array['owner', 'admin']::public.admin_role[])));
grant delete on public.services to authenticated;

create or replace function public.admin_bin_delete(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_found boolean;
  v_wait boolean := false;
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
  end if;
  if v_found is not true then raise exception 'This was not found. Refresh the page' using errcode = 'P0001'; end if;
  insert into public.admin_recycle_bin (kind, item_id, deleted_by) values (p_kind, p_id, auth.uid()) on conflict do nothing;
  if not found then raise exception 'This was already deleted. Refresh the page' using errcode = 'P0001'; end if;
  insert into public.admin_activity_log (actor_id, action, target_type, target_id) values (auth.uid(), p_kind || '.deleted', p_kind, p_id::text);
end;
$$;

create or replace function public.admin_bin_restore(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.analytics_require(array['owner', 'admin']);
  delete from public.admin_recycle_bin b using public.dealer_product_bin_settings s
  where b.kind = p_kind and b.item_id = p_id and b.gone_at is null and b.deleted_at > now() - make_interval(hours => 24 * s.keep_days);
  if not found then raise exception 'This is not in the recycle bin any more' using errcode = 'P0001'; end if;
  insert into public.admin_activity_log (actor_id, action, target_type, target_id) values (auth.uid(), p_kind || '.restored', p_kind, p_id::text);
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
      coalesce(o.odoo_order_name, d.order_number, po.odoo_order_name, case when b.kind = 'payment' then 'No order' else left(b.item_id::text, 8) end) as title,
      coalesce(o.shipping_name, dl.display_name, nullif(pp.full_name, ''), po.shipping_name, pu.email) as customer,
      coalesce(o.subtotal, d.total_paise / 100.0, p.amount) as amount,
      coalesce(o.payment_method::text, p.payment_method::text) as method,
      coalesce(o.payment_status::text, p.status::text, case when d.rejection_reason is not null then 'rejected' else d.status::text end) as status,
      coalesce(o.created_at, d.created_at, p.created_at) as "createdAt"
    from public.admin_recycle_bin b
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

alter table public.admin_recycle_bin drop constraint admin_recycle_bin_kind_check;
alter table public.admin_recycle_bin add constraint admin_recycle_bin_kind_check check (kind in ('order', 'payment', 'dealer_order'));
alter table public.services drop column deleted_at;
alter table public.service_enquiries drop column deleted_at;
