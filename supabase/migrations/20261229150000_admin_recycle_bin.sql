-- Recycle bin for the admin's orders, payments and dealer orders.
-- Only what the admin panel shows changes: the orders and payments themselves are never touched, so customers,
-- dealers, Odoo, emails and analytics see no difference. After the saved number of days
-- (dealer_product_bin_settings.keep_days, shared with the product recycle bin) an item also leaves the bin page;
-- its data stays in its own table.
-- Rollback: supabase/rollbacks/20261229_admin_recycle_bin_down.sql
create table public.admin_recycle_bin (
  kind text not null check (kind in ('order', 'payment', 'dealer_order')),
  item_id uuid not null,
  deleted_at timestamptz not null default now(),
  deleted_by uuid references auth.users (id) on delete set null,
  -- Set when it left the bin page. It stays hidden from the lists.
  gone_at timestamptz,
  primary key (kind, item_id)
);
alter table public.admin_recycle_bin enable row level security;
revoke all on public.admin_recycle_bin from anon, authenticated;
grant select on public.admin_recycle_bin to authenticated;
create policy "admin_recycle_bin_select_admin" on public.admin_recycle_bin for select to authenticated
  using ((select private.has_admin_role(array['owner', 'admin', 'support']::public.admin_role[])));

-- The lists without deleted rows. "o.*" is fixed when a view is made: recreate them after adding a column.
create view public.admin_orders with (security_invoker = true) as
  select o.* from public.orders o
  where not exists (select 1 from public.admin_recycle_bin b where b.kind = 'order' and b.item_id = o.id);
revoke all on public.admin_orders from anon, authenticated;
grant select on public.admin_orders to authenticated;

create view public.admin_dealer_orders with (security_invoker = true) as
  select o.* from public.dealer_orders o
  where not exists (select 1 from public.admin_recycle_bin b where b.kind = 'dealer_order' and b.item_id = o.id);
revoke all on public.admin_dealer_orders from anon, authenticated;
grant select on public.admin_dealer_orders to service_role;

create function public.admin_bin_delete(p_kind text, p_id uuid) returns void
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

create function public.admin_bin_restore(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.analytics_require(array['owner', 'admin']);
  delete from public.admin_recycle_bin b using public.dealer_product_bin_settings s
  where b.kind = p_kind and b.item_id = p_id and b.gone_at is null and b.deleted_at > now() - make_interval(hours => 24 * s.keep_days);
  if not found then raise exception 'This is not in the recycle bin any more' using errcode = 'P0001'; end if;
  insert into public.admin_activity_log (actor_id, action, target_type, target_id) values (auth.uid(), p_kind || '.restored', p_kind, p_id::text);
end;
$$;

-- One section of the bin page, last deleted first, with the number of items in each section.
create function public.admin_bin_list(p_kind text, p_limit integer default 10, p_offset integer default 0) returns jsonb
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
revoke all on function public.admin_bin_delete(text, uuid), public.admin_bin_restore(text, uuid), public.admin_bin_list(text, integer, integer) from public, anon;
grant execute on function public.admin_bin_delete(text, uuid), public.admin_bin_restore(text, uuid), public.admin_bin_list(text, integer, integer) to authenticated;

-- The hourly job (purge-product-history-bin) now empties these sections too.
create or replace function private.purge_product_history_bin()
returns integer
language sql
set search_path = ''
as $$
  with gone as (
    update public.dealer_product_history_bin b
    set purged_upto = b.upto, deleted_at = null
    from public.dealer_product_bin_settings s
    where b.deleted_at <= now() - make_interval(hours => 24 * s.keep_days)
    returning 1
  ), gone_items as (
    update public.admin_recycle_bin b
    set gone_at = now()
    from public.dealer_product_bin_settings s
    where b.gone_at is null and b.deleted_at <= now() - make_interval(hours => 24 * s.keep_days)
    returning 1
  )
  select ((select count(*) from gone) + (select count(*) from gone_items))::integer;
$$;

-- Payments page: the live functions of 2026-12-29, without deleted payments. A guest's name comes from the order.
CREATE OR REPLACE FUNCTION public.admin_payments_list(p_status payment_status[] DEFAULT NULL::payment_status[], p_method payment_method DEFAULT NULL::payment_method, p_sync_state text DEFAULT NULL::text, p_start timestamp with time zone DEFAULT NULL::timestamp with time zone, p_end timestamp with time zone DEFAULT NULL::timestamp with time zone, p_search text DEFAULT NULL::text, p_sort text DEFAULT 'newest'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rows jsonb;
  v_total int;
begin
  perform private.analytics_require(array['owner', 'admin', 'support']);

  with base as (
    select
      pa.id, pa.created_at, pa.user_id, pa.amount, pa.currency, pa.status, pa.payment_method,
      pa.razorpay_order_id, pa.razorpay_payment_id, pa.odoo_sale_order_id, pa.order_id,
      pa.odoo_sync_pending, pa.odoo_sync_status, pa.retry_count, pa.last_retry_at,
      pa.last_sync_error_safe, pa.failure_reason_safe, pa.paid_at,
      o.odoo_order_name,
      au.email as customer_email, coalesce(nullif(pr.full_name, ''), o.shipping_name) as customer_name,
      el.status as email_status
    from public.payment_attempts pa
    left join public.orders o on o.id = pa.order_id
    left join auth.users au on au.id = pa.user_id
    left join public.profiles pr on pr.id = pa.user_id
    left join lateral (
      select status from public.email_log where order_id = o.id order by created_at desc limit 1
    ) el on true
    where not exists (select 1 from public.admin_recycle_bin b where b.kind = 'payment' and b.item_id = pa.id)
      and (p_status is null or pa.status = any(p_status))
      and (p_method is null or pa.payment_method = p_method)
      and (p_sync_state is null or p_sync_state = '' or pa.odoo_sync_status = p_sync_state)
      and (p_start is null or pa.created_at >= p_start)
      and (p_end is null or pa.created_at < p_end)
      and (
        p_search is null or p_search = '' or
        pr.full_name ilike '%' || p_search || '%' or
        o.shipping_name ilike '%' || p_search || '%' or
        au.email ilike '%' || p_search || '%' or
        o.odoo_order_name ilike '%' || p_search || '%' or
        pa.razorpay_order_id ilike '%' || p_search || '%' or
        pa.razorpay_payment_id ilike '%' || p_search || '%'
      )
  ),
  numbered as (
    select
      base.*,
      count(*) over () as total_count,
      row_number() over (
        order by
          case when p_sort = 'oldest' then created_at end asc,
          case when p_sort = 'amount_asc' then amount end asc,
          case when p_sort = 'amount_desc' then amount end desc,
          created_at desc
      ) as rn
    from base
  ),
  page as (
    select * from numbered order by rn limit p_limit offset p_offset
  )
  select
    coalesce(jsonb_agg(to_jsonb(page) - 'total_count' - 'rn' order by page.rn), '[]'::jsonb),
    coalesce(max(page.total_count), 0)
  into v_rows, v_total
  from page;

  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_payments_kpis(p_start timestamp with time zone, p_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_result jsonb;
begin
  perform private.analytics_require(array['owner', 'admin', 'support']);

  select jsonb_build_object(
    'total_attempts', count(*) filter (where created_at >= p_start and created_at < p_end),
    'paid', count(*) filter (where created_at >= p_start and created_at < p_end and status = 'paid'),
    'pending', count(*) filter (where created_at >= p_start and created_at < p_end and status in ('created', 'pending', 'authorized')),
    'failed', count(*) filter (where created_at >= p_start and created_at < p_end and status in ('failed', 'expired')),
    'refunded', count(*) filter (where created_at >= p_start and created_at < p_end and status = 'refunded'),
    'cod', count(*) filter (where created_at >= p_start and created_at < p_end and payment_method = 'cod')
  )
  into v_result
  from public.payment_attempts pa
  where not exists (select 1 from public.admin_recycle_bin b where b.kind = 'payment' and b.item_id = pa.id);

  v_result := v_result || jsonb_build_object(
    'paid_awaiting_sync', (select count(*) from public.payment_attempts where odoo_sync_pending = true)
  );

  return v_result;
end;
$function$;
