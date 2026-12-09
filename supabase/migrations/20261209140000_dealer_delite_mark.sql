-- Where the Delite Auto logo shows in a dealer's portal: 'footer' (bottom of the side menu),
-- 'header' (top bar, beside the notification bell) or 'none'. Set by an admin per dealer.
alter table public.dealer_branding
  add column if not exists delite_mark text not null default 'footer'
  check (delite_mark in ('footer', 'header', 'none'));
