// supabase/functions/_shared/dealer/odooPort.ts
//
// OdooPort over the existing Deno Odoo client + catalog normalizers. Deno-only.
//
// Read paths reuse the SAME eligibility rules as the public storefront (CATALOG_ELIGIBILITY_DOMAIN:
// sale_ok + active + website-published), so a product archived/unpublished in Odoo is not
// purchasable by a dealer either — master availability overrides assignment (spec FR-05).
//
// The one WRITE path is createQuotation: a draft sale.order (a quotation, never auto-confirmed) with
// the dealer's contract price written explicitly into each line's price_unit. Whether Odoo SaaS
// preserves an explicit price_unit end to end MUST be proven against the live instance in Phase 0
// before pilot — see Documentations MD/dealer-portal.md ("Verification still required").

import { odooCheckAccessRights, odooCreate, odooExecuteKw, type OdooFieldMeta, odooSearchCount, odooSearchRead, type OdooConfig } from "../odoo/client.ts";
import { searchWords } from "../search.ts";
import { buildCatalogDomain, buildMediaUrl, CATALOG_ELIGIBILITY_DOMAIN, classifyCategoryId, getCategoryNameMap, OTHER_CATEGORY_IDS, STORE_INVENTORY_TRACKED, TEMPLATE_DETAIL_FIELDS, TEMPLATE_LIST_FIELDS, VEHICLE_TYPE_CATEGORY_IDS } from "../odoo/catalog.ts";
import { normalizeTemplates } from "../odoo/fetch.ts";
import type { OdooProductTemplateRecord } from "../odoo/types.ts";
import type { NewOdooProduct, OdooPort } from "./ports.ts";
import type { DealerRow, DeliveryInfo, OdooProductSummary, OdooVariantInfo, TaxRecordLite, WebsiteProduct, WebsiteProductState } from "./types.ts";

/** Above this the admin's product list is filtered by Odoo, page by page, instead of in the browser. */
const ALL_PRODUCTS_LIMIT = 5000;
const WEBSITE_PRODUCT_FIELDS = ["id", "name", "default_code", "list_price", "active", "is_published", "public_categ_ids", "product_variant_count", "write_date"];
interface WebsiteProductRecord { id: number; name: string; default_code: string | false; list_price: number; active: boolean; is_published: boolean; public_categ_ids: number[]; product_variant_count: number; write_date: string }

/** Priority order when a sale order has more than one picking — the furthest-along one wins
 * (same list customer-order-detail/index.ts uses for the storefront's own delivery display). */
const PICKING_STATE_PRIORITY = ["done", "assigned", "confirmed", "waiting", "draft", "cancel"];

/** POPULAR, UPCOMING and NEWLEY: Delite's own promotions, not something a product is. */
const PROMO_CATEGORY_IDS = new Set([11, 12, 13]);

interface VariantRecord {
  id: number;
  product_tmpl_id: [number, string];
  name: string;
  default_code: string | false;
  list_price: number;
  taxes_id: number[];
  product_template_attribute_value_ids: number[];
  free_qty?: number;
  qty_available?: number;
}

const VARIANT_FIELDS = ["id", "product_tmpl_id", "name", "default_code", "list_price", "taxes_id", "product_template_attribute_value_ids",
  // Odoo computes stock on every read, which is slow, so ask only when stock is actually used.
  ...(STORE_INVENTORY_TRACKED ? ["free_qty", "qty_available"] : [])];

// Odoo spaces out back-to-back calls (about 200 ms each), so what a screen only displays is reused for
// a minute by a warm server instance. Prices come from the database, and cart and order checks
// (getVariantInfo) always ask Odoo.
const displayCache = new Map<string, { at: number; value: Promise<unknown> }>();
function remember<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = displayCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value as Promise<T>;
  if (displayCache.size >= 200) displayCache.clear();
  const value = load();
  displayCache.set(key, { at: Date.now(), value });
  value.catch(() => displayCache.delete(key));
  return value;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** This Odoo instance rate-limits (HTTP 429) — one polite retry, then surface the failure. */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof Error && /429/.test(err.message)) {
      await sleep(600);
      return fn();
    }
    throw err;
  }
}

export class OdooDealerPort implements OdooPort {
  config: OdooConfig;
  supabaseUrl: string;
  constructor(config: OdooConfig, supabaseUrl: string) {
    this.config = config;
    this.supabaseUrl = supabaseUrl;
  }

  private async toInfos(records: VariantRecord[]): Promise<Map<number, OdooVariantInfo>> {
    const out = new Map<number, OdooVariantInfo>();
    if (records.length === 0) return out;
    const templateIds = [...new Set(records.map((r) => r.product_tmpl_id[0]))];
    const eligible = new Set(
      (await odooSearchRead<{ id: number }>(this.config, "product.template", [...CATALOG_ELIGIBILITY_DOMAIN, ["id", "in", templateIds]], ["id"])).map((t) => t.id)
    );
    const taxIds = [...new Set(records.flatMap((r) => r.taxes_id ?? []))];
    const taxes = taxIds.length ? await odooSearchRead<TaxRecordLite>(this.config, "account.tax", [["id", "in", taxIds]], ["id", "amount", "amount_type", "price_include"]) : [];
    const taxById = new Map(taxes.map((t) => [t.id, t]));
    const attrIds = [...new Set(records.flatMap((r) => r.product_template_attribute_value_ids ?? []))];
    const attrs = attrIds.length ? await odooSearchRead<{ id: number; name: string; attribute_id: [number, string] }>(this.config, "product.template.attribute.value", [["id", "in", attrIds]], ["id", "name", "attribute_id"]) : [];
    const attrById = new Map(attrs.map((a) => [a.id, { attribute: a.attribute_id[1], value: a.name }]));

    for (const r of records) {
      const attributes = (r.product_template_attribute_value_ids ?? []).map((id) => attrById.get(id)).filter((a): a is { attribute: string; value: string } => !!a);
      out.set(r.id, {
        variantId: r.id,
        templateId: r.product_tmpl_id[0],
        name: attributes.length ? `${r.name} (${attributes.map((a) => a.value).join(", ")})` : r.name,
        sku: r.default_code || null,
        publicPricePaise: Math.round(r.list_price * 100),
        purchasable: eligible.has(r.product_tmpl_id[0]),
        taxes: (r.taxes_id ?? []).map((id) => taxById.get(id)).filter((t): t is TaxRecordLite => !!t),
        attributes,
        // Stock is only a gate when the store really tracks inventory (see STORE_INVENTORY_TRACKED).
        inventoryTracked: STORE_INVENTORY_TRACKED,
        inStock: STORE_INVENTORY_TRACKED ? (typeof r.free_qty === "number" ? r.free_qty : (r.qty_available ?? 0)) > 0 : undefined,
      });
    }
    return out;
  }

  async getVariantInfo(variantIds: number[]) {
    if (variantIds.length === 0) return new Map<number, OdooVariantInfo>();
    return withRetry(async () => {
      // Archived variants are excluded by Odoo's default `active` filter → absent → "unavailable".
      const records = await odooSearchRead<VariantRecord>(this.config, "product.product", [["id", "in", variantIds]], VARIANT_FIELDS);
      return this.toInfos(records);
    });
  }

  async searchProducts(q: { text?: string; templateIds?: number[]; excludeTemplateIds?: number[]; offset: number; limit: number; detail?: boolean }) {
    return remember(`products:${JSON.stringify(q)}`, () => withRetry(async () => {
      const domain = buildCatalogDomain({ q: q.text, ids: q.templateIds, offset: q.offset, limit: q.limit });
      if (q.excludeTemplateIds?.length) domain.push(["id", "not in", q.excludeTemplateIds]);
      const total = await odooSearchCount(this.config, "product.template", domain);
      // Only a single-product detail fetch pays for description_sale — list pages stay on the
      // lean field set (same TEMPLATE_LIST_FIELDS the storefront already uses for listings).
      const templates = await odooSearchRead<OdooProductTemplateRecord & Record<string, unknown>>(this.config, "product.template", domain, q.detail ? TEMPLATE_DETAIL_FIELDS : TEMPLATE_LIST_FIELDS, { offset: q.offset, limit: q.limit, order: "name asc" });
      // `includeGallery` tracks `detail` too — a single-product detail read needs the real image
      // gallery, not just the richer field list (description_sale).
      const products = await normalizeTemplates(this.config, templates, { includeGallery: !!q.detail, supabaseUrl: this.supabaseUrl });
      const items: OdooProductSummary[] = products.map((p) => ({
        templateId: p.odooTemplateId,
        name: p.name,
        sku: p.sku ?? null,
        imageUrl: p.primaryImage,
        categories: p.categories.map((c) => c.name),
        description: p.description,
        media: q.detail ? p.media.map((m) => ({ id: m.id, url: m.url, alt: m.alt })) : undefined,
        variants: p.variants.map((v) => ({
          variantId: v.odooVariantId,
          templateId: p.odooTemplateId,
          name: v.attributes.length ? `${v.name} (${v.attributes.map((a) => a.value).join(", ")})` : v.name,
          sku: v.sku ?? null,
          publicPricePaise: Math.round(v.price * 100),
          purchasable: v.purchasable && p.purchasable,
          // Tax rows are only loaded on the quote/order path (getVariantInfo) — a listing never prices anything.
          taxes: [],
          attributes: v.attributes,
          inventoryTracked: v.inventoryTracked,
          inStock: v.inventoryTracked ? v.inStock : undefined,
        })),
      }));
      return { items, total };
    }));
  }

  async templateCategories(templateIds: number[]) {
    const out = new Map<number, { id: number; name: string; company: boolean }[]>();
    if (templateIds.length === 0) return out;
    return remember(`categories:${templateIds.join(",")}`, () => withRetry(async () => {
      const rows = await odooSearchRead<{ id: number; public_categ_ids: number[] }>(this.config, "product.template", [["id", "in", templateIds]], ["id", "public_categ_ids"]);
      const names = await getCategoryNameMap(this.config);
      const vehicleIds = new Set<number>([VEHICLE_TYPE_CATEGORY_IDS.car, VEHICLE_TYPE_CATEGORY_IDS.bike]);
      for (const r of rows) out.set(r.id, (r.public_categ_ids ?? []).filter((id) => !vehicleIds.has(id) && names.has(id)).map((id) => ({ id, name: names.get(id)!, company: classifyCategoryId(id) === "brand" })));
      return out;
    }));
  }

  async findVariantsBySku(skus: string[]) {
    const out = new Map<string, OdooVariantInfo[]>();
    if (skus.length === 0) return out;
    return withRetry(async () => {
      const byVariant = await odooSearchRead<VariantRecord>(this.config, "product.product", [["default_code", "in", skus]], VARIANT_FIELDS);
      const known = new Set(byVariant.map((v) => (v.default_code || "").toString().toLowerCase()));
      const unmatched = skus.filter((s) => !known.has(s.toLowerCase()));
      const byTemplate = unmatched.length ? await odooSearchRead<{ id: number; default_code: string }>(this.config, "product.template", [["default_code", "in", unmatched]], ["id", "default_code"]) : [];
      const templateVariants = byTemplate.length ? await odooSearchRead<VariantRecord>(this.config, "product.product", [["product_tmpl_id", "in", byTemplate.map((t) => t.id)]], VARIANT_FIELDS) : [];
      const infos = await this.toInfos([...byVariant, ...templateVariants]);
      for (const sku of skus) {
        const lower = sku.toLowerCase();
        const direct = byVariant.filter((v) => (v.default_code || "").toString().toLowerCase() === lower).map((v) => infos.get(v.id)!);
        if (direct.length) out.set(sku, direct);
        else {
          const tpl = byTemplate.filter((t) => t.default_code.toLowerCase() === lower).map((t) => t.id);
          out.set(sku, templateVariants.filter((v) => tpl.includes(v.product_tmpl_id[0])).map((v) => infos.get(v.id)!));
        }
      }
      return out;
    });
  }

  async ensurePartner(dealer: DealerRow) {
    return withRetry(async () => {
      const [existing] = await odooSearchRead<{ id: number }>(this.config, "res.partner", [["ref", "=", dealer.dealer_code]], ["id"], { limit: 1 });
      if (existing) return existing.id;
      const addr = dealer.billing_address;
      return odooCreate(this.config, "res.partner", {
        name: dealer.legal_name,
        company_type: "company",
        ref: dealer.dealer_code,
        email: dealer.contact_email,
        phone: dealer.contact_phone || false,
        vat: dealer.gstin || false,
        street: addr.line1 || false,
        street2: addr.line2 || false,
        city: addr.city || false,
        zip: addr.pincode || false,
        comment: "Delite exclusive dealer — created by the dealer portal",
      });
    });
  }

  async createQuotation(args: { partnerId: number; clientOrderRef: string; lines: { variantId: number; quantity: number; unitPrice: number }[]; note?: string }) {
    return withRetry(async () => {
      // Idempotent against a retry after a lost response: the portal's own order number is the
      // client_order_ref, so an existing quotation with that ref is reused instead of duplicated.
      const [dupe] = await odooSearchRead<{ id: number; name: string; amount_total: number }>(this.config, "sale.order", [["client_order_ref", "=", args.clientOrderRef], ["partner_id", "=", args.partnerId]], ["id", "name", "amount_total"], { limit: 1 });
      if (dupe) return { saleOrderId: dupe.id, name: dupe.name, amountTotal: dupe.amount_total };
      const saleOrderId = await odooCreate(this.config, "sale.order", {
        partner_id: args.partnerId,
        partner_invoice_id: args.partnerId,
        partner_shipping_id: args.partnerId,
        client_order_ref: args.clientOrderRef,
        note: args.note || false,
        order_line: args.lines.map((l) => [0, 0, { product_id: l.variantId, product_uom_qty: l.quantity, price_unit: l.unitPrice }]),
      });
      const [row] = await odooSearchRead<{ id: number; name: string; amount_total: number }>(this.config, "sale.order", [["id", "=", saleOrderId]], ["id", "name", "amount_total"]);
      return { saleOrderId, name: row?.name ?? "", amountTotal: row?.amount_total ?? 0 };
    });
  }

  async getOrderStates(ids: number[]) {
    if (ids.length === 0) return new Map<number, { state: string; amountTotalPaise: number }>();
    const rows = await withRetry(() => odooSearchRead<{ id: number; state: string; amount_total: number }>(this.config, "sale.order", [["id", "in", ids]], ["id", "state", "amount_total"]));
    return new Map(rows.map((r) => [r.id, { state: r.state, amountTotalPaise: Math.round(r.amount_total * 100) }]));
  }

  private async rereadState(saleOrderId: number): Promise<{ state: string; amountTotalPaise: number }> {
    const [row] = await odooSearchRead<{ id: number; state: string; amount_total: number }>(this.config, "sale.order", [["id", "=", saleOrderId]], ["id", "state", "amount_total"]);
    if (!row) throw new Error(`Odoo order ${saleOrderId} was not found after the action`);
    return { state: row.state, amountTotalPaise: Math.round(row.amount_total * 100) };
  }

  /** Confirming an already-confirmed order is a harmless no-op in Odoo — safe to call twice. */
  async confirmOrder(saleOrderId: number) {
    return withRetry(async () => {
      await odooExecuteKw(this.config, "sale.order", "action_confirm", [[saleOrderId]]);
      return this.rereadState(saleOrderId);
    });
  }

  /** Cancelling an already-cancelled order is a harmless no-op in Odoo — safe to call twice. */
  async cancelOrder(saleOrderId: number) {
    return withRetry(async () => {
      await odooExecuteKw(this.config, "sale.order", "action_cancel", [[saleOrderId]]);
      return this.rereadState(saleOrderId);
    });
  }

  /** Real delivery/fulfillment state only — never a fabricated Shipped/Delivered unless the
   * underlying stock.picking record actually supports it. Returns EVERY picking on the order (not
   * just the furthest-along one) so a partial shipment is visible, sorted furthest-along first via
   * PICKING_STATE_PRIORITY. Best-effort: non-fatal on any failure, same contract as
   * customer-order-detail/index.ts's resolveDelivery() (which still collapses to one record for the
   * storefront's simpler single-shipment display — not touched here). */
  async getDelivery(saleOrderId: number): Promise<DeliveryInfo[]> {
    try {
      return await withRetry(async () => {
        const [row] = await odooSearchRead<{ id: number; picking_ids: number[] }>(this.config, "sale.order", [["id", "=", saleOrderId]], ["id", "picking_ids"]);
        if (!row || !row.picking_ids?.length) return [];
        const pickings = await odooSearchRead<{ id: number; state: string; date_done: string | false; carrier_tracking_ref: string | false; carrier_tracking_url: string | false }>(
          this.config,
          "stock.picking",
          [["id", "in", row.picking_ids]],
          ["id", "state", "date_done", "carrier_tracking_ref", "carrier_tracking_url"]
        );
        return pickings
          .sort((a, b) => PICKING_STATE_PRIORITY.indexOf(a.state) - PICKING_STATE_PRIORITY.indexOf(b.state))
          .map((p) => ({ state: p.state, doneAt: p.date_done || null, trackingRef: p.carrier_tracking_ref || null, trackingUrl: p.carrier_tracking_url || null }));
      });
    } catch (err) {
      console.error("[dealer-odoo] delivery resolution failed (non-fatal)", err instanceof Error ? err.message : err);
      return [];
    }
  }
  async productOptions() {
    const names = await withRetry(() => getCategoryNameMap(this.config));
    const pick = (keep: (id: number) => boolean) => [...names].filter(([id]) => keep(id)).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    return { brands: pick((id) => classifyCategoryId(id) === "brand"), types: pick((id) => OTHER_CATEGORY_IDS.includes(id) && !PROMO_CATEGORY_IDS.has(id)) };
  }

  async createProduct(p: NewOdooProduct) {
    if (!(await odooCheckAccessRights(this.config, "product.template", "create"))) throw new Error("The Odoo login used by the website is not allowed to create products. Give it product rights in Odoo.");
    // Odoo rejects a whole record over one unknown field, so optional ones are only sent if this Odoo has them.
    const has = await odooExecuteKw<Record<string, OdooFieldMeta>>(this.config, "product.template", "fields_get", [["description", "barcode", "weight", "l10n_in_hsn_code"]], { attributes: ["type"] });
    const marker = `delite-request-${p.reference}`;
    if (has.description) {
      const [existing] = await odooSearchRead<{ id: number; is_published: boolean }>(this.config, "product.template", [["description", "ilike", marker], ["active", "in", [true, false]]], ["id", "is_published"], { limit: 1 });
      if (existing) return { templateId: existing.id, photosFailed: 0, published: existing.is_published };
    }
    const vehicles = p.vehicle === "both" ? [VEHICLE_TYPE_CATEGORY_IDS.car, VEHICLE_TYPE_CATEGORY_IDS.bike] : [VEHICLE_TYPE_CATEGORY_IDS[p.vehicle]];
    const templateId = await odooCreate(this.config, "product.template", {
      name: p.name,
      list_price: p.sellingPricePaise / 100,
      description_sale: p.description,
      sale_ok: true,
      is_published: p.publish,
      public_categ_ids: [[6, 0, [...new Set([...vehicles, ...p.categoryIds])]]],
      image_1920: p.photos[0],
      ...(p.sku ? { default_code: p.sku } : {}),
      ...(p.barcode && has.barcode ? { barcode: p.barcode } : {}),
      ...(p.weightGrams && has.weight ? { weight: p.weightGrams / 1000 } : {}),
      ...(p.hsnCode && has.l10n_in_hsn_code ? { l10n_in_hsn_code: p.hsnCode } : {}),
      // Odoo's staff-only notes: where it came from, and the marker that stops a second copy.
      ...(has.description ? { description: `<p>${escapeHtml(p.internalNote)}</p><p>${marker}</p>` } : {}),
    });
    // The product exists now, so a failed extra photo is reported, never thrown.
    let photosFailed = 0;
    for (const [i, image] of p.photos.slice(1).entries()) {
      try {
        await odooCreate(this.config, "product.image", { name: `${p.name} ${i + 2}`, product_tmpl_id: templateId, sequence: 10 + i, image_1920: image });
      } catch (err) {
        photosFailed++;
        console.error("[dealer-odoo] extra product photo failed", err instanceof Error ? err.message : err);
      }
    }
    return { templateId, photosFailed, published: p.publish };
  }

  // Never from the display cache: this decides what an admin sees right after archiving.
  async productStates(templateIds: number[]) {
    if (templateIds.length === 0) return new Map<number, { active: boolean; published: boolean }>();
    const rows = await withRetry(() => odooSearchRead<{ id: number; active: boolean; is_published: boolean }>(this.config, "product.template", [["id", "in", templateIds], ["active", "in", [true, false]]], ["id", "active", "is_published"], { limit: templateIds.length }));
    return new Map(rows.map((r) => [r.id, { active: r.active, published: r.is_published }]));
  }

  // Never from the display cache either: a product must show its new state right after a click.
  /** The whole list in one go, so the admin can filter it in the browser. Null when there are more than that can hold. */
  async allWebsiteProducts() {
    const everything = [["sale_ok", "=", true], ["active", "in", [true, false]]];
    const [rows, names, variants] = await Promise.all([
      withRetry(() => odooSearchRead<WebsiteProductRecord>(this.config, "product.template", everything, WEBSITE_PRODUCT_FIELDS, { limit: ALL_PRODUCTS_LIMIT + 1, order: "id asc" })),
      withRetry(() => getCategoryNameMap(this.config)),
      withRetry(() => odooSearchRead<{ product_tmpl_id: [number, string]; default_code: string }>(this.config, "product.product", [["product_tmpl_id.sale_ok", "=", true], ["active", "in", [true, false]], ["default_code", "!=", false]], ["product_tmpl_id", "default_code"], { limit: 4 * ALL_PRODUCTS_LIMIT })),
    ]);
    if (rows.length > ALL_PRODUCTS_LIMIT) return null;
    const skus = new Map<number, string[]>();
    for (const v of variants) skus.set(v.product_tmpl_id[0], [...(skus.get(v.product_tmpl_id[0]) ?? []), v.default_code]);
    return rows.map((r) => {
      const others = (skus.get(r.id) ?? []).filter((sku) => sku !== r.default_code);
      return { ...this.toWebsiteProduct(r, names), ...(others.length > 0 ? { variantSkus: others.join(" ") } : {}) };
    });
  }

  private toWebsiteProduct(r: WebsiteProductRecord, names: Map<number, string>): WebsiteProduct {
    return {
      templateId: r.id,
      name: r.name,
      sku: r.default_code || null,
      pricePaise: Math.round(r.list_price * 100),
      imageUrl: buildMediaUrl(this.supabaseUrl, "product.template", r.id, "image_512", r.write_date),
      vehicle: (["car", "bike"] as const).filter((v) => r.public_categ_ids.includes(VEHICLE_TYPE_CATEGORY_IDS[v])).join(", ") || null,
      brand: r.public_categ_ids.filter((id) => classifyCategoryId(id) === "brand").map((id) => names.get(id)).filter(Boolean).join(", ") || null,
      variants: r.product_variant_count,
      state: !r.active ? "archived" : r.is_published ? "live" : "hidden",
    };
  }

  async websiteProducts(q: { text?: string; state?: WebsiteProductState; templateId?: number; offset: number; limit: number }) {
    const domain: unknown[] = q.templateId ? [["id", "=", q.templateId], ["active", "in", [true, false]]] : [["sale_ok", "=", true], ["active", "=", q.state !== "archived"]];
    if (!q.templateId && (q.state === "live" || q.state === "hidden")) domain.push(["is_published", "=", q.state === "live"]);
    for (const word of searchWords(q.text)) domain.push("|", "|", ["name", "ilike", word], ["default_code", "ilike", word], ["product_variant_ids.default_code", "ilike", word]);
    const [total, rows, names] = await Promise.all([
      withRetry(() => odooSearchCount(this.config, "product.template", domain)),
      withRetry(() => odooSearchRead<WebsiteProductRecord>(this.config, "product.template", domain, WEBSITE_PRODUCT_FIELDS, { offset: q.offset, limit: q.limit, order: "id asc" })),
      withRetry(() => getCategoryNameMap(this.config)),
    ]);
    return { items: rows.map((r) => this.toWebsiteProduct(r, names)), total };
  }

  /** Odoo archives and brings back the product's variants together with it. */
  async setProductState(templateId: number, state: { active: boolean; published: boolean }) {
    if (!(await odooCheckAccessRights(this.config, "product.template", "write"))) throw new Error("The Odoo login used by the website is not allowed to change products. Give it product rights in Odoo.");
    await withRetry(() => odooExecuteKw(this.config, "product.template", "write", [[templateId], { active: state.active, is_published: state.published }]));
    displayCache.clear();
  }

  async openOrderCount(templateId: number) {
    const lines = await withRetry(() => odooSearchRead<{ order_id: [number, string]; product_uom_qty: number; qty_delivered: number }>(this.config, "sale.order.line", [["product_id.product_tmpl_id", "=", templateId], ["order_id.state", "in", ["draft", "sent", "sale"]]], ["order_id", "product_uom_qty", "qty_delivered"], { limit: 1000 }));
    return new Set(lines.filter((l) => l.qty_delivered < l.product_uom_qty).map((l) => l.order_id[0])).size;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
