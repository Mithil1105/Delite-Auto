-- Saves many draft prices (and, optionally, product assignments / MOQ changes) in ONE call and ONE
-- transaction. Before this, an import saved one row at a time (3 to 4 database calls per row, about
-- 0.6 s each from the Mumbai function to the Tokyo database), so a 422-row file ran out of time part-way.
--
--   p_access  jsonb array of dealer_product_access rows to insert or update (keyed by dealer + variant)
--   p_drafts  jsonb array of draft prices; any draft the dealer already has for the same
--             product and tier is replaced
--
-- Returns the new drafts as [{ "id", "variantId", "minQty" }] so the caller can write its audit trail.
-- All or nothing: a bad row rolls the whole batch back. Server-only, like dealer_apply_price_plan.

create or replace function public.dealer_save_draft_batch(p_dealer_id uuid, p_access jsonb, p_drafts jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  saved jsonb;
begin
  if jsonb_array_length(coalesce(p_access, '[]'::jsonb)) > 0 then
    insert into public.dealer_product_access
      (dealer_id, odoo_template_id, odoo_variant_id, sku, product_name, is_visible, is_orderable,
       minimum_quantity, quantity_multiple, featured_rank, updated_by, updated_at)
    select p_dealer_id, x.odoo_template_id, x.odoo_variant_id, x.sku, x.product_name, x.is_visible, x.is_orderable,
           x.minimum_quantity, x.quantity_multiple, x.featured_rank, x.updated_by, now()
      from jsonb_to_recordset(p_access) as x(
        odoo_template_id integer, odoo_variant_id integer, sku text, product_name text, is_visible boolean,
        is_orderable boolean, minimum_quantity integer, quantity_multiple integer, featured_rank integer, updated_by uuid)
    on conflict (dealer_id, odoo_variant_id) do update set
      odoo_template_id = excluded.odoo_template_id,
      sku = excluded.sku,
      product_name = excluded.product_name,
      is_visible = excluded.is_visible,
      is_orderable = excluded.is_orderable,
      minimum_quantity = excluded.minimum_quantity,
      quantity_multiple = excluded.quantity_multiple,
      featured_rank = excluded.featured_rank,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at;
  end if;

  if jsonb_array_length(coalesce(p_drafts, '[]'::jsonb)) = 0 then
    return '[]'::jsonb;
  end if;

  -- A new draft replaces the dealer's earlier draft for the same product and tier (never a published price).
  delete from public.dealer_price_rules r
   using jsonb_to_recordset(p_drafts) as d(odoo_variant_id integer, min_quantity integer)
   where r.dealer_id = p_dealer_id
     and r.status = 'draft'
     and r.odoo_variant_id = d.odoo_variant_id
     and r.min_quantity = d.min_quantity;

  with inserted as (
    insert into public.dealer_price_rules
      (dealer_id, odoo_variant_id, min_quantity, unit_price_paise, currency, tax_basis, starts_at, ends_at, status, deal_note, created_by)
    select p_dealer_id, d.odoo_variant_id, d.min_quantity, d.unit_price_paise, 'INR', d.tax_basis,
           nullif(d.starts_at, '')::timestamptz, nullif(d.ends_at, '')::timestamptz, 'draft', d.deal_note, d.created_by
      from jsonb_to_recordset(p_drafts) as d(
        odoo_variant_id integer, min_quantity integer, unit_price_paise bigint, tax_basis text,
        starts_at text, ends_at text, deal_note text, created_by uuid)
    returning id, odoo_variant_id, min_quantity
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'variantId', odoo_variant_id, 'minQty', min_quantity)), '[]'::jsonb)
    into saved
    from inserted;

  return saved;
end;
$$;

revoke execute on function public.dealer_save_draft_batch(uuid, jsonb, jsonb) from public, anon, authenticated;
