-- Dealer portal: which website a dealer's own page is on (<site>/dealer/<portal_slug>).
-- Additive: every existing dealer stays on the Delite site. Rollback: supabase/rollbacks/20261226_dealer_portal_site_down.sql
alter table public.dealers
  add column if not exists portal_site text not null default 'delite' check (portal_site in ('delite', '4nmats'));
