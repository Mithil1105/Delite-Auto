-- Optional mobile number per dealer user, usable for sign-in. Apply BEFORE deploying admin-dealers
-- and dealer-portal. See Documentations MD/dealer-multi-user-mobile.md.
alter table public.dealer_users
  add column phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');

create unique index dealer_users_phone_key on public.dealer_users (phone) where phone is not null;
