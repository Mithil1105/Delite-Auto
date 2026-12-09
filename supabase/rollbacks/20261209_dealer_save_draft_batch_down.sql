-- Undo 20261209100000_dealer_save_draft_batch.sql. Redeploy the older admin-dealers function first
-- (it saves drafts one row at a time and does not call this function). Loses nothing else.
drop function if exists public.dealer_save_draft_batch(uuid, jsonb, jsonb);
