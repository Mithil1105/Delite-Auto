-- Undo 20261208120000_dealer_user_name.sql. Redeploy the older functions first. Loses saved names.
alter table public.dealer_users drop column if exists full_name;
