-- Each dealer user's own name, shown in the portal header and in admin. Apply BEFORE deploying
-- admin-dealers and dealer-portal. See Documentations MD/dealer-user-names.md.
alter table public.dealer_users
  add column full_name text check (full_name is null or char_length(full_name) between 1 and 120);
