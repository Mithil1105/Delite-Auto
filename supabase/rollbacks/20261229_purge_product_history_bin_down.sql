-- pg_cron stays installed: another job may use it by then.
select cron.unschedule('purge-product-history-bin');
drop function if exists private.purge_product_history_bin();
