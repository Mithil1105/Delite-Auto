-- Deleted orders and payments show in the lists again; no order or payment data is lost.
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
      au.email as customer_email, pr.full_name as customer_name,
      el.status as email_status
    from public.payment_attempts pa
    left join public.orders o on o.id = pa.order_id
    left join auth.users au on au.id = pa.user_id
    left join public.profiles pr on pr.id = pa.user_id
    left join lateral (
      select status from public.email_log where order_id = o.id order by created_at desc limit 1
    ) el on true
    where (p_status is null or pa.status = any(p_status))
      and (p_method is null or pa.payment_method = p_method)
      and (p_sync_state is null or p_sync_state = '' or pa.odoo_sync_status = p_sync_state)
      and (p_start is null or pa.created_at >= p_start)
      and (p_end is null or pa.created_at < p_end)
      and (
        p_search is null or p_search = '' or
        pr.full_name ilike '%' || p_search || '%' or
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
  from public.payment_attempts;

  v_result := v_result || jsonb_build_object(
    'paid_awaiting_sync', (select count(*) from public.payment_attempts where odoo_sync_pending = true)
  );

  return v_result;
end;
$function$;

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
  )
  select count(*)::integer from gone;
$$;

drop function if exists public.admin_bin_list(text, integer, integer);
drop function if exists public.admin_bin_restore(text, uuid);
drop function if exists public.admin_bin_delete(text, uuid);
drop view if exists public.admin_dealer_orders;
drop view if exists public.admin_orders;
drop table if exists public.admin_recycle_bin;
