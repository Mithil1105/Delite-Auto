-- The numbers beside each dealer in the admin list, in one question instead of four per dealer.
-- Only the admin-dealers function (service role) may ask. Rollback: drop function public.dealer_list_stats(uuid[]);
create function public.dealer_list_stats(p_ids uuid[])
returns table (dealer_id uuid, assigned_count bigint, last_order_at timestamptz, last_login_at timestamptz, owner_email text, pending_id uuid, pending_number text)
language sql stable set search_path = '' as $$
  select d.id,
    (select count(*) from public.dealer_product_access a where a.dealer_id = d.id),
    (select max(o.created_at) from public.dealer_orders o where o.dealer_id = d.id),
    (select max(u.last_login_at) from public.dealer_users u where u.dealer_id = d.id),
    (select u.email::text from public.dealer_users u where u.dealer_id = d.id and u.role::text = 'owner' limit 1),
    w.id, w.order_number::text
  from public.dealers d
  left join lateral (
    select o.id, o.order_number from public.dealer_orders o
    where o.dealer_id = d.id and o.status::text = 'quotation' order by o.created_at desc limit 1
  ) w on true
  where d.id = any (p_ids);
$$;
revoke all on function public.dealer_list_stats(uuid[]) from public, anon, authenticated;
grant execute on function public.dealer_list_stats(uuid[]) to service_role;
