-- Empties the product recycle bin by itself. Every hour, whatever has been in it for the saved number of days
-- (dealer_product_bin_settings.keep_days) leaves for good, also when nobody opens the admin panel.
-- Rollback: supabase/rollbacks/20261229_purge_product_history_bin_down.sql
create extension if not exists pg_cron;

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
revoke all on function private.purge_product_history_bin() from public, anon, authenticated;

select cron.schedule('purge-product-history-bin', '0 * * * *', 'select private.purge_product_history_bin()');
