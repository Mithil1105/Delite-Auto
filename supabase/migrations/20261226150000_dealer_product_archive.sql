-- Archiving a dealer's approved product, and a dealer asking for that. Additive only.
-- Apply BEFORE deploying admin-dealers and dealer-portal. See Documentations MD/dealer-product-requests.md.
alter table public.dealer_product_requests drop constraint dealer_product_requests_status_check;
alter table public.dealer_product_requests add constraint dealer_product_requests_status_check
  check (status in ('pending', 'changes_needed', 'rejected', 'publishing', 'approved', 'archived'));

-- Set while the dealer waits for an answer to "please take this off the website".
alter table public.dealer_product_requests add column removal_reason text check (char_length(removal_reason) <= 1000);
