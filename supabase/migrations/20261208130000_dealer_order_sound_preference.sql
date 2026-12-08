-- Per-user preference for spoken/chime dealer order alerts. Enabled by default.
alter table public.dealer_users
  add column if not exists order_sounds_enabled boolean not null default true;
