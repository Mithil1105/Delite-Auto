// supabase/functions/_shared/dealer/supabaseRepo.ts
//
// Postgres implementation of DealerRepo, over the service-role client (the dealer_* tables have RLS
// enabled with no policies — see the migrations). Deno-only: imported by the Edge Functions, never by
// the browser bundle or Vitest.

import { newestPerProduct, productNumberIn } from "./payload.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { DealerError } from "./errors.ts";
import { isMobileLoginEmail } from "./mobile.ts";
import type { PublishPlan } from "./pricing.ts";
import type { DealerRepo, DealerStats, NewAccess, NewAudit, NewDealer, NewOnlinePayment, NewOrder, NewOrderItem, NewProductRequest, NewRule, NewSupportRequest } from "./ports.ts";
import type { OnlinePaymentRow, OnlinePaymentStatus, ProductBinRow, ProductRequestRow, ProductRequestStatus, SupportRequestRow, SupportStatus } from "./types.ts";
import type {
  AccessRow,
  AdminGrantRow,
  AuditRow,
  BrandingRow,
  CartItemRow,
  DealerRow,
  DealerStatus,
  DealerUserRow,
  InsightItem,
  OfferRow,
  OrderItemRow,
  OrderRow,
  OrderStatus,
  PriceRuleRow,
  PriceStatus,
} from "./types.ts";

function check<T>(res: { data: T | null; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) {
    console.error(`[dealer-repo] ${what}:`, res.error.code, res.error.message);
    throw new Error(`Database error (${what})`);
  }
  return res.data as T;
}

/** Rows asked for per read. Supabase answers with at most its "Max rows" setting (1,000 by default), so a bigger `.limit()` is silently cut. */
const READ_PAGE = 1000;

/**
 * Reads every row of a query, page after page. `page` must return its rows in a fixed order, with the
 * exact count requested on the first page. Used for the lists that grow with a dealer's catalogue.
 */
async function readAllRows<T>(
  what: string,
  page: (from: number, to: number, withCount: boolean) => PromiseLike<{ data: unknown[] | null; count?: number | null; error: { message: string; code?: string } | null }>
): Promise<T[]> {
  const out: T[] = [];
  let total: number | null = null;
  for (;;) {
    const res = await page(out.length, out.length + READ_PAGE - 1, total === null);
    const rows = check(res as never, what) as T[];
    if (total === null) total = typeof res.count === "number" ? res.count : -1;
    out.push(...rows);
    // With a count, stop when everything has arrived; without one, stop at the first short page.
    if (rows.length === 0 || (total >= 0 ? out.length >= total : rows.length < READ_PAGE)) return out;
  }
}

/** Keeps PostgREST filter syntax characters out of a user-typed search term. */
function safeSearch(term: string): string {
  return term.replace(/[,()%*\\:"']/g, " ").trim().slice(0, 80);
}

export class SupabaseDealerRepo implements DealerRepo {
  db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async listDealers(f: { search?: string; status?: DealerStatus; offset: number; limit: number; sortBy?: "name" | "status" | "code" | "created" | "updated"; sortDir?: "asc" | "desc"; onlyIds?: string[] }) {
    const column = { name: "display_name", status: "status", code: "dealer_code", created: "created_at", updated: "updated_at" }[f.sortBy ?? "created"];
    const ascending = (f.sortDir ?? (f.sortBy ? "asc" : "desc")) === "asc";
    let q = this.db.from("dealers").select("*", { count: "exact" }).order(column, { ascending }).order("created_at", { ascending: false }).range(f.offset, f.offset + f.limit - 1);
    if (f.onlyIds) q = q.in("id", f.onlyIds.length ? f.onlyIds : ["00000000-0000-0000-0000-000000000000"]);
    if (f.status) q = q.eq("status", f.status);
    // Only fields the list shows (name, code, email). Every typed word must match one of them.
    for (const word of safeSearch(f.search ?? "").split(/\s+/).filter(Boolean).slice(0, 5)) {
      const like = `%${word.replace(/_/g, "\\_")}%`;
      const logins = check(await this.db.from("dealer_users").select("dealer_id").ilike("email", like).limit(100), "listDealers.logins") as { dealer_id: string }[];
      const byLogin = logins.length ? `,id.in.(${[...new Set(logins.map((u) => u.dealer_id))].join(",")})` : "";
      q = q.or(`display_name.ilike.${like},dealer_code.ilike.${like},contact_email.ilike.${like}${byLogin}`);
    }
    const res = await q;
    if (res.error) check(res as never, "listDealers");
    return { rows: (res.data ?? []) as DealerRow[], total: res.count ?? 0 };
  }
  async getDealer(id: string) {
    return check(await this.db.from("dealers").select("*").eq("id", id).maybeSingle(), "getDealer") as DealerRow | null;
  }
  async getDealers(ids: string[]) {
    if (ids.length === 0) return [];
    return check(await this.db.from("dealers").select("*").in("id", ids), "getDealers") as DealerRow[];
  }
  async getDealerBySlug(slug: string) {
    return check(await this.db.from("dealers").select("*").eq("portal_slug", slug).maybeSingle(), "getDealerBySlug") as DealerRow | null;
  }
  async insertDealer(row: NewDealer) {
    const res = await this.db.from("dealers").insert(row).select("*").single();
    if (res.error?.code === "23505") throw new DealerError("CONFLICT", /portal_slug/.test(res.error.message) ? "That portal address is already taken" : "Dealer code already exists — please try again");
    return check(res, "insertDealer") as DealerRow;
  }
  async updateDealer(id: string, patch: Partial<DealerRow>) {
    const { id: _id, created_at: _c, ...rest } = patch;
    const res = await this.db.from("dealers").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", id).select("*").single();
    if (res.error?.code === "23505") throw new DealerError("CONFLICT", "That portal address is already taken");
    return check(res, "updateDealer") as DealerRow;
  }
  async activateDealer(id: string) {
    return check(await this.db.from("dealers").update({ status: "active", updated_at: new Date().toISOString() }).eq("id", id).eq("status", "invited").select("*").maybeSingle(), "activateDealer") as DealerRow | null;
  }
  async activateDealerUser(id: string, at: string) {
    return check(await this.db.from("dealer_users").update({ status: "active", last_login_at: at }).eq("id", id).eq("status", "invited").select("*").maybeSingle(), "activateDealerUser") as DealerUserRow | null;
  }
  async dealerStats(ids: string[]) {
    const out = new Map<string, DealerStats>();
    if (ids.length === 0) return out;
    const rows = check(await this.db.rpc("dealer_list_stats", { p_ids: ids }), "dealerStats") as { dealer_id: string; assigned_count: number; last_order_at: string | null; last_login_at: string | null; owner_email: string | null; pending_id: string | null; pending_number: string | null }[];
    for (const r of rows) {
      out.set(r.dealer_id, {
        assignedCount: Number(r.assigned_count),
        lastOrderAt: r.last_order_at,
        lastLoginAt: r.last_login_at,
        ownerEmail: r.owner_email,
        pendingOrder: r.pending_id ? { id: r.pending_id, orderNumber: r.pending_number ?? "", status: "quotation" } : null,
      });
    }
    return out;
  }
  async getBranding(dealerId: string) {
    return check(await this.db.from("dealer_branding").select("*").eq("dealer_id", dealerId).maybeSingle(), "getBranding") as BrandingRow | null;
  }
  async getBrandings(dealerIds: string[]) {
    if (dealerIds.length === 0) return [];
    return check(await this.db.from("dealer_branding").select("*").in("dealer_id", dealerIds), "getBrandings") as BrandingRow[];
  }
  async upsertBranding(dealerId: string, patch: Partial<Omit<BrandingRow, "dealer_id" | "updated_at">>) {
    return check(await this.db.from("dealer_branding").upsert({ dealer_id: dealerId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "dealer_id" }).select("*").single(), "upsertBranding") as BrandingRow;
  }

  async listDealerUsers(dealerId: string) {
    return check(await this.db.from("dealer_users").select("*").eq("dealer_id", dealerId), "listDealerUsers") as DealerUserRow[];
  }
  async getDealerAccount(authUserId: string) {
    const row = check(await this.db.from("dealer_users").select("*, dealer:dealers(*)").eq("auth_user_id", authUserId).maybeSingle(), "getDealerAccount") as (DealerUserRow & { dealer: DealerRow | null }) | null;
    if (!row) return { user: null, dealer: null };
    const { dealer, ...user } = row;
    return { user: user as DealerUserRow, dealer };
  }
  async getDealerUserByAuthId(authUserId: string) {
    return check(await this.db.from("dealer_users").select("*").eq("auth_user_id", authUserId).maybeSingle(), "getDealerUserByAuthId") as DealerUserRow | null;
  }
  async getDealerUserByPhone(phone: string) {
    return check(await this.db.from("dealer_users").select("*").eq("phone", phone).maybeSingle(), "getDealerUserByPhone") as DealerUserRow | null;
  }
  async getDealerUserByEmail(email: string) {
    return check(await this.db.from("dealer_users").select("*").eq("email", email.toLowerCase()).maybeSingle(), "getDealerUserByEmail") as DealerUserRow | null;
  }
  async insertDealerUser(row: Omit<DealerUserRow, "id">) {
    const res = await this.db.from("dealer_users").insert(row).select("*").single();
    if (res.error?.code === "23505") throw new DealerError("CONFLICT", "That user already belongs to a dealer");
    return check(res, "insertDealerUser") as DealerUserRow;
  }
  async updateDealerUser(id: string, patch: Partial<DealerUserRow>) {
    const { id: _id, ...rest } = patch;
    return check(await this.db.from("dealer_users").update(rest).eq("id", id).select("*").single(), "updateDealerUser") as DealerUserRow;
  }

  async listAccess(dealerId: string) {
    return readAllRows<AccessRow>("listAccess", (from, to, withCount) =>
      this.db.from("dealer_product_access").select("*", withCount ? { count: "exact" } : undefined).eq("dealer_id", dealerId).order("id").range(from, to)
    );
  }
  async upsertAccess(rows: NewAccess[]) {
    if (rows.length === 0) return;
    const stamped = rows.map((r) => ({ ...r, updated_at: new Date().toISOString() }));
    check(await this.db.from("dealer_product_access").upsert(stamped, { onConflict: "dealer_id,odoo_variant_id" }), "upsertAccess");
  }
  async deleteAccess(dealerId: string, variantIds: number[]) {
    if (variantIds.length === 0) return;
    check(await this.db.from("dealer_product_access").delete().eq("dealer_id", dealerId).in("odoo_variant_id", variantIds), "deleteAccess");
  }

  async listRules(dealerId: string, opts?: { statuses?: PriceStatus[]; variantIds?: number[] }) {
    return readAllRows<PriceRuleRow>("listRules", (from, to, withCount) => {
      let q = this.db.from("dealer_price_rules").select("*", withCount ? { count: "exact" } : undefined).eq("dealer_id", dealerId);
      if (opts?.statuses) q = q.in("status", opts.statuses);
      if (opts?.variantIds) q = q.in("odoo_variant_id", opts.variantIds);
      return q.order("id").range(from, to);
    });
  }
  async saveDraftBatch(dealerId: string, batch: { access: NewAccess[]; drafts: NewRule[] }) {
    if (batch.access.length === 0 && batch.drafts.length === 0) return [];
    const res = await this.db.rpc("dealer_save_draft_batch", {
      p_dealer_id: dealerId,
      p_access: batch.access.map((r) => ({ odoo_template_id: r.odoo_template_id, odoo_variant_id: r.odoo_variant_id, sku: r.sku, product_name: r.product_name, is_visible: r.is_visible, is_orderable: r.is_orderable, minimum_quantity: r.minimum_quantity, quantity_multiple: r.quantity_multiple, featured_rank: r.featured_rank, updated_by: r.updated_by })),
      p_drafts: batch.drafts.map((d) => ({ odoo_variant_id: d.odoo_variant_id, min_quantity: d.min_quantity ?? 1, unit_price_paise: d.unit_price_paise, tax_basis: d.tax_basis, starts_at: d.starts_at, ends_at: d.ends_at, deal_note: d.deal_note, created_by: d.created_by })),
    });
    return check(res as never, "saveDraftBatch") as { id: string; variantId: number; minQty: number }[];
  }
  async insertRule(row: NewRule) {
    const res = await this.db.from("dealer_price_rules").insert(row).select("*").single();
    if (res.error?.code === "23P01") throw new DealerError("CONFLICT", "Overlapping active price windows for the same product are not allowed");
    return check(res, "insertRule") as PriceRuleRow;
  }
  async deleteDraftRules(dealerId: string, ids: string[]) {
    if (ids.length === 0) return;
    check(await this.db.from("dealer_price_rules").delete().eq("dealer_id", dealerId).eq("status", "draft").in("id", ids), "deleteDraftRules");
  }
  async applyPricePlan(dealerId: string, plan: PublishPlan) {
    const res = await this.db.rpc("dealer_apply_price_plan", { p_dealer_id: dealerId, p_plan: plan });
    // 23P01 = exclusion_violation: the DB-level backstop for overlapping active windows.
    if (res.error?.code === "23P01") throw new DealerError("CONFLICT", "Overlapping active price windows for the same product are not allowed");
    check(res as never, "applyPricePlan");
  }

  async listCart(dealerId: string) {
    return check(await this.db.from("dealer_cart_items").select("*").eq("dealer_id", dealerId).order("updated_at"), "listCart") as CartItemRow[];
  }
  async upsertCartItem(dealerId: string, variantId: number, quantity: number, quotedPricePaise: number | null) {
    check(await this.db.from("dealer_cart_items").upsert({ dealer_id: dealerId, odoo_variant_id: variantId, quantity, quoted_price_paise: quotedPricePaise, updated_at: new Date().toISOString() }, { onConflict: "dealer_id,odoo_variant_id" }), "upsertCartItem");
  }
  async setCartQuotedPrices(dealerId: string, prices: Map<number, number>) {
    for (const [variantId, paise] of prices) {
      check(await this.db.from("dealer_cart_items").update({ quoted_price_paise: paise }).eq("dealer_id", dealerId).eq("odoo_variant_id", variantId), "setCartQuotedPrices");
    }
  }
  async deleteCartItems(dealerId: string, variantIds: number[]) {
    if (variantIds.length === 0) return;
    check(await this.db.from("dealer_cart_items").delete().eq("dealer_id", dealerId).in("odoo_variant_id", variantIds), "deleteCartItems");
  }
  async deleteCartItem(dealerId: string, variantId: number) {
    check(await this.db.from("dealer_cart_items").delete().eq("dealer_id", dealerId).eq("odoo_variant_id", variantId), "deleteCartItem");
  }
  async clearCart(dealerId: string) {
    check(await this.db.from("dealer_cart_items").delete().eq("dealer_id", dealerId), "clearCart");
  }

  async insertOrder(order: NewOrder, items: NewOrderItem[]) {
    const res = await this.db.rpc("dealer_insert_order", { p_order: order, p_items: items });
    const data = check(res as never, "insertOrder") as { created: boolean; order: OrderRow };
    return { order: data.order, created: data.created };
  }
  async getOrder(id: string) {
    return check(await this.db.from("dealer_orders").select("*").eq("id", id).maybeSingle(), "getOrder") as OrderRow | null;
  }
  async getOrderByKey(dealerId: string, key: string) {
    return check(await this.db.from("dealer_orders").select("*").eq("dealer_id", dealerId).eq("idempotency_key", key).maybeSingle(), "getOrderByKey") as OrderRow | null;
  }
  async listOrders(f: { forAdminList?: boolean; dealerId?: string; dealerIds?: string[]; status?: OrderStatus; offset: number; limit: number }) {
    let q = this.db.from(f.forAdminList ? "admin_dealer_orders" : "dealer_orders").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(f.offset, f.offset + f.limit - 1);
    if (f.dealerId) q = q.eq("dealer_id", f.dealerId);
    if (f.dealerIds) q = q.in("dealer_id", f.dealerIds.length ? f.dealerIds : ["00000000-0000-0000-0000-000000000000"]);
    if (f.status) q = q.eq("status", f.status);
    const res = await q;
    if (res.error) check(res as never, "listOrders");
    return { rows: (res.data ?? []) as OrderRow[], total: res.count ?? 0 };
  }
  async listPendingSync(limit: number, dealerIds?: string[]) {
    let q = this.db.from("dealer_orders").select("*").eq("status", "pending_sync").order("created_at").limit(limit);
    if (dealerIds) q = q.in("dealer_id", dealerIds.length ? dealerIds : ["00000000-0000-0000-0000-000000000000"]);
    return check(await q, "listPendingSync") as OrderRow[];
  }
  async sumOpenOrders(dealerId: string) {
    const rows = check(await this.db.from("dealer_orders").select("total_paise").eq("dealer_id", dealerId).in("status", ["pending_sync", "quotation", "confirmed"]).limit(10000), "sumOpenOrders") as { total_paise: number }[];
    return rows.reduce((sum, r) => sum + Number(r.total_paise), 0);
  }
  async listInsightItems(dealerId: string, sinceIso: string): Promise<InsightItem[]> {
    const orders = check(await this.db.from("dealer_orders").select("id,created_at").eq("dealer_id", dealerId).neq("status", "cancelled").gte("created_at", sinceIso).limit(5000), "insights.orders") as { id: string; created_at: string }[];
    if (orders.length === 0) return [];
    const created = new Map(orders.map((o) => [o.id, o.created_at]));
    const items = check(await this.db.from("dealer_order_items").select("order_id,odoo_variant_id,product_name,quantity,line_total_paise").in("order_id", orders.map((o) => o.id)).limit(20000), "insights.items") as Omit<InsightItem, "created_at">[];
    return items.map((i) => ({ ...i, created_at: created.get(i.order_id) ?? sinceIso }));
  }
  async listOrderItems(orderId: string) {
    return check(await this.db.from("dealer_order_items").select("*").eq("order_id", orderId).order("product_name"), "listOrderItems") as OrderItemRow[];
  }
  async updateOrder(id: string, patch: Partial<OrderRow>) {
    const { id: _id, ...rest } = patch;
    return check(await this.db.from("dealer_orders").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", id).select("*").single(), "updateOrder") as OrderRow;
  }
  async updateOrderIfStatus(id: string, expectedStatus: OrderStatus, patch: Partial<OrderRow>) {
    const { id: _id, ...rest } = patch;
    // `.maybeSingle()` returns { data: null, error: null } when the WHERE matched 0 rows (status
    // already changed concurrently) — exactly the signal orders.accept/orders.reject need.
    const res = await this.db.from("dealer_orders").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", id).eq("status", expectedStatus).select("*").maybeSingle();
    return check(res, "updateOrderIfStatus") as OrderRow | null;
  }
  async updateOrderIfUnpaid(id: string, patch: Partial<OrderRow>) {
    const { id: _id, ...rest } = patch;
    // One statement: the WHERE only matches while the order is still unpaid, so of two requests that arrive together exactly one gets the row back.
    const res = await this.db.from("dealer_orders").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", id).is("payment_received_at", null).select("*").maybeSingle();
    return check(res, "updateOrderIfUnpaid") as OrderRow | null;
  }
  async insertOnlinePayment(row: NewOnlinePayment) {
    return check(await this.db.from("dealer_order_payments").insert(row).select("*").single(), "insertOnlinePayment") as OnlinePaymentRow;
  }
  async getOnlinePaymentByRazorpayOrder(razorpayOrderId: string) {
    return check(await this.db.from("dealer_order_payments").select("*").eq("razorpay_order_id", razorpayOrderId).maybeSingle(), "getOnlinePaymentByRazorpayOrder") as OnlinePaymentRow | null;
  }
  async listOnlinePayments(dealerOrderId: string) {
    return check(await this.db.from("dealer_order_payments").select("*").eq("dealer_order_id", dealerOrderId).order("created_at", { ascending: false }).limit(50), "listOnlinePayments") as OnlinePaymentRow[];
  }
  async updateOnlinePaymentIf(id: string, from: OnlinePaymentStatus[], patch: Partial<OnlinePaymentRow>) {
    const { id: _id, ...rest } = patch;
    const res = await this.db.from("dealer_order_payments").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", id).in("status", from).select("*").maybeSingle();
    return check(res, "updateOnlinePaymentIf") as OnlinePaymentRow | null;
  }
  async dealerIdsWithPendingOrders(dealerIds?: string[]) {
    let q = this.db.from("dealer_orders").select("dealer_id").eq("status", "quotation");
    if (dealerIds) q = q.in("dealer_id", dealerIds.length ? dealerIds : ["00000000-0000-0000-0000-000000000000"]);
    const rows = check(await q, "dealerIdsWithPendingOrders") as { dealer_id: string }[];
    return new Set(rows.map((r) => r.dealer_id));
  }
  async countOrdersAwaitingDecision(dealerIds?: string[]) {
    let q = this.db.from("dealer_orders").select("id", { count: "exact", head: true }).eq("status", "quotation");
    if (dealerIds) q = q.in("dealer_id", dealerIds.length ? dealerIds : ["00000000-0000-0000-0000-000000000000"]);
    const res = await q;
    if (res.error) check(res as never, "countOrdersAwaitingDecision");
    return res.count ?? 0;
  }
  async countOrdersByStatus(dealerId: string) {
    const rows = check(await this.db.from("dealer_orders").select("status").eq("dealer_id", dealerId).limit(10000), "countOrdersByStatus") as { status: string }[];
    const out: Record<string, number> = {};
    for (const r of rows) out[r.status] = (out[r.status] ?? 0) + 1;
    return out;
  }

  async appendAudit(entry: NewAudit) {
    const res = await this.db.from("dealer_audit_log").insert(entry);
    // An audit write failing must never take down the user's action, but it must be loud in the logs.
    if (res.error) console.error("[dealer-repo] AUDIT WRITE FAILED", entry.event_type, res.error.message);
  }
  async appendAuditBatch(entries: NewAudit[]) {
    if (entries.length === 0) return;
    const res = await this.db.from("dealer_audit_log").insert(entries);
    if (res.error) console.error("[dealer-repo] AUDIT WRITE FAILED (batch of", entries.length, ")", res.error.message);
  }
  async listAudit(f: { dealerId: string; offset: number; limit: number; category?: string; entity?: string; entityId?: string; fromIso?: string; toIso?: string; search?: string; exceptEntity?: string }) {
    let q = this.db.from("dealer_audit_log").select("*", { count: "exact" }).eq("dealer_id", f.dealerId).order("id", { ascending: false }).range(f.offset, f.offset + f.limit - 1);
    if (f.category) q = q.ilike("event_type", `${safeSearch(f.category)}.%`);
    if (f.entity) q = q.eq("entity", f.entity);
    if (f.exceptEntity) q = q.or(`entity.is.null,entity.neq.${f.exceptEntity}`);
    if (f.entityId) q = q.eq("entity_id", f.entityId);
    if (f.fromIso) q = q.gte("created_at", f.fromIso);
    if (f.toIso) q = q.lte("created_at", f.toIso);
    if (f.search) q = q.ilike("event_type", `%${safeSearch(f.search)}%`);
    const res = await q;
    if (res.error) check(res as never, "listAudit");
    return { rows: (res.data ?? []) as AuditRow[], total: res.count ?? 0 };
  }
  async listProductHistory(f: { events: string[]; dealerIds?: string[]; requestId?: string; search?: string; fromIso?: string; toIso?: string; perProduct?: boolean; hiddenUpto?: Map<string, number>; offset: number; limit: number }) {
    if (f.dealerIds && f.dealerIds.length === 0) return { rows: [], total: 0 };
    const words = safeSearch(f.search ?? "");
    let match = "";
    if (words) {
      const like = `%${words.replace(/_/g, "\\_")}%`;
      const number = productNumberIn(words);
      // Entries written before the number was logged are found through the request itself.
      const found = number === null ? null : (check(await this.db.from("dealer_product_requests").select("id").eq("request_number", number).maybeSingle(), "listProductHistory.number") as { id: string } | null);
      match = `new_value->>name.ilike.${like},new_value->>number.ilike.${like}${found ? `,entity_id.eq.${found.id}` : ""}`;
    }
    const matching = (columns: string) => {
      let q = this.db.from("dealer_audit_log").select(columns, { count: "exact" }).eq("entity", "product_request").in("event_type", f.events);
      if (f.dealerIds) q = q.in("dealer_id", f.dealerIds);
      if (f.requestId) q = q.eq("entity_id", f.requestId);
      if (f.fromIso) q = q.gte("created_at", f.fromIso);
      if (f.toIso) q = q.lte("created_at", f.toIso);
      if (match) q = q.or(match);
      return q.order("id", { ascending: false });
    };
    if (!f.perProduct) {
      const res = await matching("*").range(f.offset, f.offset + f.limit - 1);
      return { rows: (check(res as never, "listProductHistory") ?? []) as AuditRow[], total: res.count ?? 0 };
    }
    // Only ids first, 1000 at a time (the most one read returns), then the full entries of this page.
    const entries: { id: number; entity_id: string | null }[] = [];
    for (;;) {
      const part = (check((await matching("id, entity_id").range(entries.length, entries.length + 999)) as never, "listProductHistory.ids") ?? []) as typeof entries;
      entries.push(...part);
      if (part.length < 1000) break;
    }
    const { ids, changes } = newestPerProduct(entries, f.hiddenUpto);
    const wanted = ids.slice(f.offset, f.offset + f.limit);
    if (wanted.length === 0) return { rows: [], total: ids.length, changes };
    const rows = check(await this.db.from("dealer_audit_log").select("*").in("id", wanted).order("id", { ascending: false }), "listProductHistory.rows") as AuditRow[];
    return { rows, total: ids.length, changes };
  }
  async auditEntries(ids: number[]) {
    if (ids.length === 0) return [];
    return check(await this.db.from("dealer_audit_log").select("*").in("id", ids), "auditEntries") as AuditRow[];
  }
  async listProductBin(dealerIds?: string[]) {
    if (dealerIds && dealerIds.length === 0) return [];
    const rows: ProductBinRow[] = [];
    for (;;) {
      let q = this.db.from("dealer_product_history_bin").select("*");
      if (dealerIds) q = q.in("dealer_id", dealerIds);
      const part = (check(await q.order("request_id").range(rows.length, rows.length + 999), "listProductBin") ?? []) as ProductBinRow[];
      rows.push(...part);
      if (part.length < 1000) return rows;
    }
  }
  async saveProductBin(row: ProductBinRow) {
    check(await this.db.from("dealer_product_history_bin").upsert(row).select("request_id").single(), "saveProductBin");
  }
  async updateProductBinIf(requestId: string, deletedAt: string, patch: Partial<ProductBinRow>) {
    return check(await this.db.from("dealer_product_history_bin").update(patch).eq("request_id", requestId).eq("deleted_at", deletedAt).select("request_id").maybeSingle(), "updateProductBinIf") !== null;
  }
  async productBinDays() {
    return (check(await this.db.from("dealer_product_bin_settings").select("keep_days").eq("id", true).single(), "productBinDays") as { keep_days: number }).keep_days;
  }
  async setProductBinDays(days: number) {
    check(await this.db.from("dealer_product_bin_settings").upsert({ id: true, keep_days: days }).select("id").single(), "setProductBinDays");
  }
  async countAudit(f: { eventTypes: string[]; sinceIso: string; dealerIds?: string[] }) {
    const out: Record<string, number> = {};
    await Promise.all(
      f.eventTypes.map(async (type) => {
        let q = this.db.from("dealer_audit_log").select("id", { count: "exact", head: true }).eq("event_type", type).gte("created_at", f.sinceIso);
        if (f.dealerIds) q = q.in("dealer_id", f.dealerIds);
        const res = await q;
        out[type] = res.count ?? 0;
      })
    );
    return out;
  }

  async insertSupportRequest(row: NewSupportRequest) {
    return check(await this.db.from("dealer_support_requests").insert(row).select("*").single(), "insertSupportRequest") as SupportRequestRow;
  }
  async getSupportRequest(id: string) {
    return check(await this.db.from("dealer_support_requests").select("*").eq("id", id).maybeSingle(), "getSupportRequest") as SupportRequestRow | null;
  }
  async updateSupportRequest(id: string, patch: Partial<Pick<SupportRequestRow, "status" | "reply">>) {
    return check(await this.db.from("dealer_support_requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("*").single(), "updateSupportRequest") as SupportRequestRow;
  }
  async listSupportRequests(f: { dealerId?: string; onlyIds?: string[]; status?: SupportStatus | "unresolved"; byPriority?: boolean; offset: number; limit: number }) {
    if (f.onlyIds && f.onlyIds.length === 0) return { rows: [], total: 0 };
    let q = this.db.from("dealer_support_requests").select("*", { count: "exact" });
    if (f.dealerId) q = q.eq("dealer_id", f.dealerId);
    if (f.onlyIds) q = q.in("dealer_id", f.onlyIds);
    if (f.status === "unresolved") q = q.neq("status", "resolved");
    else if (f.status) q = q.eq("status", f.status);
    if (f.byPriority) q = q.order("priority", { ascending: false });
    const res = await q.order("created_at", { ascending: false }).range(f.offset, f.offset + f.limit - 1);
    return { rows: (check(res, "listSupportRequests") ?? []) as SupportRequestRow[], total: res.count ?? 0 };
  }

  async insertProductRequest(row: NewProductRequest) {
    return check(await this.db.from("dealer_product_requests").insert(row).select("*").single(), "insertProductRequest") as ProductRequestRow;
  }
  async getProductRequest(id: string) {
    return check(await this.db.from("dealer_product_requests").select("*").eq("id", id).maybeSingle(), "getProductRequest") as ProductRequestRow | null;
  }
  async updateProductRequestIf(id: string, expected: { status: ProductRequestStatus; updatedAt: string }, patch: Partial<ProductRequestRow>) {
    return check(await this.db.from("dealer_product_requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("status", expected.status).eq("updated_at", expected.updatedAt).select("*").maybeSingle(), "updateProductRequestIf") as ProductRequestRow | null;
  }
  async deleteProductRequestIf(id: string, expected: { status: ProductRequestStatus; updatedAt: string }) {
    const gone = check(await this.db.from("dealer_product_requests").delete().eq("id", id).eq("status", expected.status).eq("updated_at", expected.updatedAt).select("id").maybeSingle(), "deleteProductRequestIf");
    return gone !== null;
  }
  async productRequestsByTemplate(templateIds: number[]) {
    if (templateIds.length === 0) return [];
    // The ids travel in the address, which has a length limit.
    const parts: number[][] = [];
    for (let i = 0; i < templateIds.length; i += 500) parts.push(templateIds.slice(i, i + 500));
    const found = await Promise.all(parts.map(async (ids) => (check(await this.db.from("dealer_product_requests").select("*").in("odoo_template_id", ids), "productRequestsByTemplate") ?? []) as ProductRequestRow[]));
    return found.flat();
  }
  async listProductRequests(f: { dealerId?: string; onlyIds?: string[]; status?: ProductRequestStatus; askedRemoval?: boolean; offset: number; limit: number }) {
    if (f.onlyIds && f.onlyIds.length === 0) return { rows: [], total: 0 };
    let q = this.db.from("dealer_product_requests").select("*", { count: "exact" });
    if (f.dealerId) q = q.eq("dealer_id", f.dealerId);
    if (f.onlyIds) q = q.in("dealer_id", f.onlyIds);
    if (f.status) q = q.eq("status", f.status);
    if (f.askedRemoval) q = q.not("removal_reason", "is", null);
    const res = await q.order("created_at", { ascending: false }).range(f.offset, f.offset + f.limit - 1);
    return { rows: (check(res, "listProductRequests") ?? []) as ProductRequestRow[], total: res.count ?? 0 };
  }

  async listOffers(dealerId: string) {
    return check(await this.db.from("dealer_offers").select("*").eq("dealer_id", dealerId).order("created_at", { ascending: false }).limit(100), "listOffers") as OfferRow[];
  }
  async insertOffer(row: Omit<OfferRow, "id" | "created_at">) {
    return check(await this.db.from("dealer_offers").insert(row).select("*").single(), "insertOffer") as OfferRow;
  }
  async deleteOffer(dealerId: string, id: string) {
    check(await this.db.from("dealer_offers").delete().eq("dealer_id", dealerId).eq("id", id), "deleteOffer");
  }

  async getAdminGrant(userId: string) {
    return check(await this.db.from("dealer_admin_grants").select("*").eq("auth_user_id", userId).maybeSingle(), "getAdminGrant") as AdminGrantRow | null;
  }
  async upsertAdminGrant(row: Omit<AdminGrantRow, "updated_at">) {
    return check(await this.db.from("dealer_admin_grants").upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "auth_user_id" }).select("*").single(), "upsertAdminGrant") as AdminGrantRow;
  }
  async accountNames(ids: string[]) {
    const out: Record<string, string> = {};
    const rows = check(await this.db.from("profiles").select("id,full_name").in("id", ids), "accountNames") as { id: string; full_name: string | null }[];
    for (const r of rows) if (r.full_name?.trim()) out[r.id] = r.full_name.trim();
    await Promise.all(
      ids.filter((id) => !out[id]).map(async (id) => {
        const email = (await this.db.auth.admin.getUserById(id)).data?.user?.email;
        if (email && !isMobileLoginEmail(email)) out[id] = email;
      })
    );
    return out;
  }
  async listAdminsByRole(role: string) {
    const rows = check(await this.db.from("profiles").select("id,full_name").eq("admin_role", role).limit(200), "listAdminsByRole") as { id: string; full_name: string | null }[];
    return rows.map((r) => ({ id: r.id, fullName: r.full_name }));
  }
}
