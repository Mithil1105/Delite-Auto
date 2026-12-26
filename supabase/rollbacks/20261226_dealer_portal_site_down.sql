-- Rollback for 20261226190000_dealer_portal_site.sql (every dealer is on the Delite site again).
alter table public.dealers drop column if exists portal_site;
delete from supabase_migrations.schema_migrations where version = '20261226190000';
