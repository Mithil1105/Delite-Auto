// supabase/functions/_shared/dealer/memory.ts
//
// In-memory implementations of every port: a repository that mirrors the Postgres constraints
// (uniques, the overlap exclusion, immutable audit), a fake Odoo with a small realistic catalogue,
// and a fake auth/invite port. Used only by the Vitest end-to-end suite
// — the SAME engine runs against these and against Postgres+Odoo. TEST-ONLY: never imported by the Edge
// Functions or the browser bundle.

import { newestPerProduct, productNumberIn } from "./payload.ts";
import { matchesSearch } from "../search.ts";
import { SUPPORT_PRIORITIES, type ProductBinRow, type ProductRequestRow, type ProductRequestStatus, type SupportRequestRow, type SupportStatus, type WebsiteProduct, type WebsiteProductState } from "./types.ts";
import type { NewOdooProduct, NewOnlinePayment, NewProductRequest, NewSupportRequest, PaymentPort, PhotoPort } from "./ports.ts";
import { DealerError } from "./errors.ts";
import { windowsOverlap, type PublishPlan } from "./pricing.ts";
import type {
  AuthPort,
  DealerRepo,
  DealerStats,
  NewAccess,
  NewAudit,
  NewDealer,
  NewOrder,
  NewOrderItem,
  NewRule,
  NotifierPort,
  OdooPort,
  RealtimePort,
} from "./ports.ts";
import type {
  AccessRow,
  AdminGrantRow,
  AuditRow,
  BrandingRow,
  CartItemRow,
  DealerRow,
  DealerStatus,
  DealerUserRow,
  DeliveryInfo,
  InsightItem,
  OdooProductMediaItem,
  OdooProductSummary,
  OdooVariantInfo,
  OrderItemRow,
  OrderRow,
  OfferRow,
  OnlinePaymentRow,
  OnlinePaymentStatus,
  OrderStatus,
  PriceRuleRow,
  PriceStatus,
} from "./types.ts";

function uuid(): string {
  return globalThis.crypto.randomUUID();
}

export interface MemoryState {
  dealers: DealerRow[];
  users: DealerUserRow[];
  branding: BrandingRow[];
  access: AccessRow[];
  rules: PriceRuleRow[];
  cart: CartItemRow[];
  orders: OrderRow[];
  orderItems: OrderItemRow[];
  onlinePayments: OnlinePaymentRow[];
  audit: AuditRow[];
  orderSeq: number;
  auditSeq: number;
  offers: OfferRow[];
  support: SupportRequestRow[];
  productRequests: ProductRequestRow[];
  productBin: ProductBinRow[];
  productBinDays: number;
  grants: AdminGrantRow[];
  /** Admin accounts known to the test harness (id, name, role) for the grants screen. */
  admins: { id: string; fullName: string | null; role: string }[];
}

export function emptyState(): MemoryState {
  return { dealers: [], users: [], branding: [], access: [], rules: [], cart: [], orders: [], orderItems: [], onlinePayments: [], audit: [], orderSeq: 1000, auditSeq: 0, offers: [], grants: [], admins: [], support: [], productRequests: [], productBin: [], productBinDays: 30 };
}

export class MemoryRepo implements DealerRepo {
  state: MemoryState;
  clock: () => Date;
  constructor(state: MemoryState = emptyState(), clock: () => Date = () => new Date()) {
    this.state = state;
    this.clock = clock;
  }
  private ts(): string {
    return this.clock().toISOString();
  }

  async listDealers(f: { search?: string; status?: DealerStatus; offset: number; limit: number; sortBy?: "name" | "status" | "code" | "created" | "updated"; sortDir?: "asc" | "desc"; onlyIds?: string[] }) {
    const words = (f.search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (d: DealerRow) => {
      const fields = [d.display_name, d.dealer_code, d.contact_email, ...this.state.users.filter((u) => u.dealer_id === d.id).map((u) => u.email)].map((v) => v.toLowerCase());
      return words.every((w) => fields.some((v) => v.includes(w)));
    };
    const key: Record<string, (d: DealerRow) => string> = { name: (d) => d.display_name.toLowerCase(), status: (d) => d.status, code: (d) => d.dealer_code, created: (d) => d.created_at, updated: (d) => d.updated_at };
    const pick = key[f.sortBy ?? "created"] ?? key.created;
    const sign = (f.sortDir ?? (f.sortBy ? "asc" : "desc")) === "asc" ? 1 : -1;
    const all = this.state.dealers
      .filter((d) => (!f.onlyIds || f.onlyIds.includes(d.id)) && (!f.status || d.status === f.status) && matches(d))
      .sort((a, b) => sign * pick(a).localeCompare(pick(b)));
    return { rows: all.slice(f.offset, f.offset + f.limit), total: all.length };
  }
  async getDealer(id: string) {
    return this.state.dealers.find((d) => d.id === id) ?? null;
  }
  async getDealers(ids: string[]) {
    return this.state.dealers.filter((d) => ids.includes(d.id));
  }
  async getDealerBySlug(slug: string) {
    return this.state.dealers.find((d) => d.portal_slug === slug) ?? null;
  }
  async insertDealer(row: NewDealer) {
    if (row.portal_slug && this.state.dealers.some((d) => d.portal_slug === row.portal_slug)) throw new DealerError("CONFLICT", "That portal address is already taken");
    if (this.state.dealers.some((d) => d.dealer_code === row.dealer_code)) throw new DealerError("CONFLICT", "Dealer code already exists — try again");
    const dealer: DealerRow = { ...row, id: uuid(), created_at: this.ts(), updated_at: this.ts() };
    this.state.dealers.push(dealer);
    return dealer;
  }
  async updateDealer(id: string, patch: Partial<DealerRow>) {
    const idx = this.state.dealers.findIndex((d) => d.id === id);
    if (idx < 0) throw new DealerError("NOT_FOUND", "Dealer not found");
    // Strictly monotonic so optimistic-lock tokens always change, even within one millisecond.
    const prev = this.state.dealers[idx].updated_at;
    let next = this.ts();
    if (next <= prev) next = new Date(Date.parse(prev) + 1).toISOString();
    this.state.dealers[idx] = { ...this.state.dealers[idx], ...patch, updated_at: next };
    return this.state.dealers[idx];
  }
  async activateDealer(id: string) {
    return this.state.dealers.some((d) => d.id === id && d.status === "invited") ? this.updateDealer(id, { status: "active" }) : null;
  }
  async activateDealerUser(id: string, at: string) {
    return this.state.users.some((u) => u.id === id && u.status === "invited") ? this.updateDealerUser(id, { status: "active", last_login_at: at }) : null;
  }
  async dealerStats(ids: string[]) {
    const out = new Map<string, DealerStats>();
    for (const id of ids) {
      const users = this.state.users.filter((u) => u.dealer_id === id);
      const orders = this.state.orders.filter((o) => o.dealer_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      const pending = orders.find((o) => o.status === "quotation");
      out.set(id, {
        assignedCount: this.state.access.filter((a) => a.dealer_id === id).length,
        lastOrderAt: orders[0]?.created_at ?? null,
        lastLoginAt: users.map((u) => u.last_login_at).filter((x): x is string => !!x).sort().pop() ?? null,
        ownerEmail: users.find((u) => u.role === "owner")?.email ?? null,
        pendingOrder: pending ? { id: pending.id, orderNumber: pending.order_number, status: pending.status } : null,
      });
    }
    return out;
  }
  async dealerIdsWithPendingOrders(dealerIds?: string[]) {
    const scoped = dealerIds ? new Set(dealerIds) : null;
    return new Set(this.state.orders.filter((o) => o.status === "quotation" && (!scoped || scoped.has(o.dealer_id))).map((o) => o.dealer_id));
  }
  async countOrdersAwaitingDecision(dealerIds?: string[]) {
    const scoped = dealerIds ? new Set(dealerIds) : null;
    return this.state.orders.filter((o) => o.status === "quotation" && (!scoped || scoped.has(o.dealer_id))).length;
  }
  async getBranding(dealerId: string) {
    return this.state.branding.find((b) => b.dealer_id === dealerId) ?? null;
  }
  async getBrandings(dealerIds: string[]) {
    return this.state.branding.filter((b) => dealerIds.includes(b.dealer_id));
  }
  async upsertBranding(dealerId: string, patch: Partial<Omit<BrandingRow, "dealer_id" | "updated_at">>) {
    let row = this.state.branding.find((b) => b.dealer_id === dealerId);
    if (!row) {
      row = { dealer_id: dealerId, logo_path: null, cover_path: null, accent_color: "#10148F", tagline: null, welcome_text: null, show_public_price: false, delite_mark: "footer", updated_at: this.ts() };
      this.state.branding.push(row);
    }
    Object.assign(row, patch, { updated_at: this.ts() });
    return row;
  }

  async listDealerUsers(dealerId: string) {
    return this.state.users.filter((u) => u.dealer_id === dealerId);
  }
  async getDealerAccount(authUserId: string) {
    const user = await this.getDealerUserByAuthId(authUserId);
    return { user, dealer: user ? await this.getDealer(user.dealer_id) : null };
  }
  async getDealerUserByAuthId(authUserId: string) {
    return this.state.users.find((u) => u.auth_user_id === authUserId) ?? null;
  }
  async getDealerUserByPhone(phone: string) {
    return this.state.users.find((u) => u.phone === phone) ?? null;
  }
  async getDealerUserByEmail(email: string) {
    return this.state.users.find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null;
  }
  async insertDealerUser(row: Omit<DealerUserRow, "id">) {
    if (this.state.users.some((u) => u.auth_user_id === row.auth_user_id)) throw new DealerError("CONFLICT", "That user already belongs to a dealer");
    const user: DealerUserRow = { ...row, id: uuid() };
    this.state.users.push(user);
    return user;
  }
  async updateDealerUser(id: string, patch: Partial<DealerUserRow>) {
    const idx = this.state.users.findIndex((u) => u.id === id);
    if (idx < 0) throw new DealerError("NOT_FOUND", "Dealer user not found");
    this.state.users[idx] = { ...this.state.users[idx], ...patch };
    return this.state.users[idx];
  }

  async listAccess(dealerId: string) {
    return this.state.access.filter((a) => a.dealer_id === dealerId);
  }
  async upsertAccess(rows: NewAccess[]) {
    for (const row of rows) {
      const idx = this.state.access.findIndex((a) => a.dealer_id === row.dealer_id && a.odoo_variant_id === row.odoo_variant_id);
      if (idx >= 0) this.state.access[idx] = { ...this.state.access[idx], ...row, updated_at: this.ts() };
      else this.state.access.push({ ...row, id: uuid(), updated_at: this.ts() });
    }
  }
  async deleteAccess(dealerId: string, variantIds: number[]) {
    this.state.access = this.state.access.filter((a) => !(a.dealer_id === dealerId && variantIds.includes(a.odoo_variant_id)));
  }

  async listRules(dealerId: string, opts?: { statuses?: PriceStatus[]; variantIds?: number[] }) {
    return this.state.rules.filter((r) => r.dealer_id === dealerId && (!opts?.statuses || opts.statuses.includes(r.status)) && (!opts?.variantIds || opts.variantIds.includes(r.odoo_variant_id)));
  }
  async insertRule(row: NewRule) {
    if (!(row.unit_price_paise > 0)) throw new DealerError("VALIDATION", "Price must be positive");
    const rule: PriceRuleRow = { ...row, id: uuid(), version: 1, created_at: this.ts(), updated_at: this.ts() };
    this.assertNoActiveOverlap(rule);
    this.state.rules.push(rule);
    return rule;
  }
  private assertNoActiveOverlap(rule: PriceRuleRow): void {
    if (rule.status !== "active") return;
    const clash = this.state.rules.some((r) => r.id !== rule.id && r.status === "active" && r.dealer_id === rule.dealer_id && r.odoo_variant_id === rule.odoo_variant_id && r.min_quantity === rule.min_quantity && windowsOverlap(r, rule));
    if (clash) throw new DealerError("CONFLICT", "Overlapping active price windows for the same product are not allowed");
  }
  async deleteDraftRules(dealerId: string, ids: string[]) {
    this.state.rules = this.state.rules.filter((r) => !(r.dealer_id === dealerId && r.status === "draft" && ids.includes(r.id)));
  }
  async saveDraftBatch(dealerId: string, batch: { access: NewAccess[]; drafts: NewRule[] }) {
    // All or nothing, like dealer_save_draft_batch: check everything before changing anything.
    if (batch.drafts.some((d) => !(d.unit_price_paise > 0))) throw new DealerError("VALIDATION", "Price must be positive");
    for (const row of batch.access) {
      const idx = this.state.access.findIndex((a) => a.dealer_id === dealerId && a.odoo_variant_id === row.odoo_variant_id);
      if (idx >= 0) this.state.access[idx] = { ...this.state.access[idx], ...row, dealer_id: dealerId, updated_at: this.ts() };
      else this.state.access.push({ ...row, dealer_id: dealerId, id: uuid(), updated_at: this.ts() });
    }
    const replaced = new Set(batch.drafts.map((d) => `${d.odoo_variant_id}:${d.min_quantity ?? 1}`));
    this.state.rules = this.state.rules.filter((r) => !(r.dealer_id === dealerId && r.status === "draft" && replaced.has(`${r.odoo_variant_id}:${r.min_quantity ?? 1}`)));
    return batch.drafts.map((d) => {
      const rule: PriceRuleRow = { ...d, dealer_id: dealerId, id: uuid(), version: 1, created_at: this.ts(), updated_at: this.ts() };
      this.state.rules.push(rule);
      return { id: rule.id, variantId: rule.odoo_variant_id, minQty: rule.min_quantity ?? 1 };
    });
  }
  async applyPricePlan(dealerId: string, plan: PublishPlan) {
    // Atomic like the SQL function: validate first on a copy, then commit.
    const next = this.state.rules.map((r) => ({ ...r }));
    for (const r of next) {
      if (r.dealer_id === dealerId && r.status === "active" && plan.expireIds.includes(r.id)) Object.assign(r, { status: "expired", ends_at: plan.at, version: r.version + 1, updated_at: this.ts() });
    }
    for (const a of plan.activate) {
      const r = next.find((x) => x.id === a.id && x.dealer_id === dealerId && x.status === "draft");
      if (r) Object.assign(r, { status: "active", starts_at: a.startsAt, ends_at: a.endsAt, version: r.version + 1, updated_at: this.ts() });
    }
    const actives = next.filter((r) => r.status === "active" && r.dealer_id === dealerId);
    for (let i = 0; i < actives.length; i++) {
      for (let j = i + 1; j < actives.length; j++) {
        if (actives[i].odoo_variant_id === actives[j].odoo_variant_id && actives[i].min_quantity === actives[j].min_quantity && windowsOverlap(actives[i], actives[j])) {
          throw new DealerError("CONFLICT", "Overlapping active price windows for the same product are not allowed");
        }
      }
    }
    this.state.rules = next;
  }

  async listCart(dealerId: string) {
    return this.state.cart.filter((c) => c.dealer_id === dealerId);
  }
  async upsertCartItem(dealerId: string, variantId: number, quantity: number, quotedPricePaise: number | null) {
    const row = this.state.cart.find((c) => c.dealer_id === dealerId && c.odoo_variant_id === variantId);
    if (row) Object.assign(row, { quantity, quoted_price_paise: quotedPricePaise, updated_at: this.ts() });
    else this.state.cart.push({ id: uuid(), dealer_id: dealerId, odoo_variant_id: variantId, quantity, quoted_price_paise: quotedPricePaise, updated_at: this.ts() });
  }
  async setCartQuotedPrices(dealerId: string, prices: Map<number, number>) {
    for (const c of this.state.cart) if (c.dealer_id === dealerId && prices.has(c.odoo_variant_id)) c.quoted_price_paise = prices.get(c.odoo_variant_id)!;
  }
  async deleteCartItem(dealerId: string, variantId: number) {
    this.state.cart = this.state.cart.filter((c) => !(c.dealer_id === dealerId && c.odoo_variant_id === variantId));
  }
  async deleteCartItems(dealerId: string, variantIds: number[]) {
    this.state.cart = this.state.cart.filter((c) => !(c.dealer_id === dealerId && variantIds.includes(c.odoo_variant_id)));
  }
  async clearCart(dealerId: string) {
    this.state.cart = this.state.cart.filter((c) => c.dealer_id !== dealerId);
  }

  async insertOrder(order: NewOrder, items: NewOrderItem[]) {
    const existing = this.state.orders.find((o) => o.dealer_id === order.dealer_id && o.idempotency_key === order.idempotency_key);
    if (existing) return { order: existing, created: false };
    const row: OrderRow = { ...order, id: uuid(), order_number: `DLR-${String(this.state.orderSeq++).padStart(6, "0")}`, created_at: this.ts(), updated_at: this.ts() };
    this.state.orders.push(row);
    for (const item of items) this.state.orderItems.push({ ...item, id: uuid(), order_id: row.id });
    return { order: row, created: true };
  }
  async getOrder(id: string) {
    return this.state.orders.find((o) => o.id === id) ?? null;
  }
  async getOrderByKey(dealerId: string, key: string) {
    return this.state.orders.find((o) => o.dealer_id === dealerId && o.idempotency_key === key) ?? null;
  }
  /** Stands in for the recycle bin table, which the database itself fills. */
  readonly deletedOrders = new Set<string>();
  async listOrders(f: { forAdminList?: boolean; dealerId?: string; dealerIds?: string[]; status?: OrderStatus; offset: number; limit: number }) {
    const all = this.state.orders.filter((o) => !(f.forAdminList && this.deletedOrders.has(o.id)) && (!f.dealerId || o.dealer_id === f.dealerId) && (!f.dealerIds || f.dealerIds.includes(o.dealer_id)) && (!f.status || o.status === f.status)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { rows: all.slice(f.offset, f.offset + f.limit), total: all.length };
  }
  async listPendingSync(limit: number, dealerIds?: string[]) {
    return this.state.orders.filter((o) => o.status === "pending_sync" && (!dealerIds || dealerIds.includes(o.dealer_id))).sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, limit);
  }
  async sumOpenOrders(dealerId: string) {
    return this.state.orders.filter((o) => o.dealer_id === dealerId && (o.status === "pending_sync" || o.status === "quotation" || o.status === "confirmed")).reduce((sum, o) => sum + o.total_paise, 0);
  }
  async listInsightItems(dealerId: string, sinceIso: string): Promise<InsightItem[]> {
    const orders = this.state.orders.filter((o) => o.dealer_id === dealerId && o.status !== "cancelled" && o.created_at >= sinceIso);
    const out: InsightItem[] = [];
    for (const o of orders) for (const i of this.state.orderItems.filter((x) => x.order_id === o.id)) out.push({ order_id: o.id, created_at: o.created_at, odoo_variant_id: i.odoo_variant_id, product_name: i.product_name, quantity: i.quantity, line_total_paise: i.line_total_paise });
    return out;
  }
  async listOrderItems(orderId: string) {
    return this.state.orderItems.filter((i) => i.order_id === orderId);
  }
  async updateOrder(id: string, patch: Partial<OrderRow>) {
    const idx = this.state.orders.findIndex((o) => o.id === id);
    if (idx < 0) throw new DealerError("NOT_FOUND", "Order not found");
    this.state.orders[idx] = { ...this.state.orders[idx], ...patch, updated_at: this.ts() };
    return this.state.orders[idx];
  }
  async updateOrderIfStatus(id: string, expectedStatus: OrderStatus, patch: Partial<OrderRow>) {
    const idx = this.state.orders.findIndex((o) => o.id === id);
    if (idx < 0 || this.state.orders[idx].status !== expectedStatus) return null;
    this.state.orders[idx] = { ...this.state.orders[idx], ...patch, updated_at: this.ts() };
    return this.state.orders[idx];
  }
  async updateOrderIfUnpaid(id: string, patch: Partial<OrderRow>) {
    const idx = this.state.orders.findIndex((o) => o.id === id);
    if (idx < 0 || this.state.orders[idx].payment_received_at) return null;
    this.state.orders[idx] = { ...this.state.orders[idx], ...patch, updated_at: this.ts() };
    return this.state.orders[idx];
  }
  async insertOnlinePayment(row: NewOnlinePayment) {
    if (this.state.onlinePayments.some((p) => p.razorpay_order_id === row.razorpay_order_id)) throw new Error("duplicate razorpay_order_id");
    const made: OnlinePaymentRow = { ...row, id: uuid(), currency: "INR", razorpay_payment_id: null, status: "created", method: null, failure_reason: null, paid_via: null, paid_at: null, created_at: this.ts(), updated_at: this.ts() };
    this.state.onlinePayments.push(made);
    return made;
  }
  async getOnlinePaymentByRazorpayOrder(razorpayOrderId: string) {
    return this.state.onlinePayments.find((p) => p.razorpay_order_id === razorpayOrderId) ?? null;
  }
  async listOnlinePayments(dealerOrderId: string) {
    return this.state.onlinePayments.filter((p) => p.dealer_order_id === dealerOrderId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async updateOnlinePaymentIf(id: string, from: OnlinePaymentStatus[], patch: Partial<OnlinePaymentRow>) {
    const idx = this.state.onlinePayments.findIndex((p) => p.id === id);
    if (idx < 0 || !from.includes(this.state.onlinePayments[idx].status)) return null;
    // The database's unique constraint on razorpay_payment_id.
    if (patch.razorpay_payment_id && this.state.onlinePayments.some((p) => p.id !== id && p.razorpay_payment_id === patch.razorpay_payment_id)) throw new Error("duplicate razorpay_payment_id");
    this.state.onlinePayments[idx] = { ...this.state.onlinePayments[idx], ...patch, updated_at: this.ts() };
    return this.state.onlinePayments[idx];
  }
  async countOrdersByStatus(dealerId: string) {
    const out: Record<string, number> = {};
    for (const o of this.state.orders) if (o.dealer_id === dealerId) out[o.status] = (out[o.status] ?? 0) + 1;
    return out;
  }

  async appendAudit(entry: NewAudit) {
    this.state.audit.push({ ...entry, id: ++this.state.auditSeq, created_at: this.ts() });
  }
  async appendAuditBatch(entries: NewAudit[]) {
    for (const entry of entries) await this.appendAudit(entry);
  }
  async listAudit(f: { dealerId: string; offset: number; limit: number; category?: string; entity?: string; entityId?: string; fromIso?: string; toIso?: string; search?: string; exceptEntity?: string }) {
    let all = this.state.audit.filter((a) => a.dealer_id === f.dealerId);
    if (f.category) all = all.filter((a) => a.event_type.startsWith(`${f.category}.`));
    if (f.entity) all = all.filter((a) => a.entity === f.entity);
    if (f.exceptEntity) all = all.filter((a) => a.entity !== f.exceptEntity);
    if (f.entityId) all = all.filter((a) => a.entity_id === f.entityId);
    if (f.fromIso) all = all.filter((a) => a.created_at >= f.fromIso!);
    if (f.toIso) all = all.filter((a) => a.created_at <= f.toIso!);
    if (f.search) {
      const needle = f.search.toLowerCase();
      all = all.filter((a) => a.event_type.toLowerCase().includes(needle));
    }
    all = all.slice().sort((a, b) => b.id - a.id);
    return { rows: all.slice(f.offset, f.offset + f.limit), total: all.length };
  }
  async listProductHistory(f: { events: string[]; dealerIds?: string[]; requestId?: string; search?: string; fromIso?: string; toIso?: string; perProduct?: boolean; hiddenUpto?: Map<string, number>; offset: number; limit: number }) {
    const needle = f.search?.toLowerCase();
    const number = f.search ? productNumberIn(f.search) : null;
    const numbered = this.state.productRequests.find((r) => r.request_number === number)?.id;
    const all = this.state.audit
      .filter((a) => {
        const v = (a.new_value ?? {}) as { name?: string; number?: string };
        return a.entity === "product_request" && f.events.includes(a.event_type)
          && (!f.dealerIds || (!!a.dealer_id && f.dealerIds.includes(a.dealer_id)))
          && (!f.requestId || a.entity_id === f.requestId)
          && (!f.fromIso || a.created_at >= f.fromIso) && (!f.toIso || a.created_at <= f.toIso)
          && (!needle || !!v.name?.toLowerCase().includes(needle) || !!v.number?.toLowerCase().includes(needle) || (!!numbered && a.entity_id === numbered));
      })
      .sort((a, b) => b.id - a.id);
    if (!f.perProduct) return { rows: all.slice(f.offset, f.offset + f.limit), total: all.length };
    const { ids, changes } = newestPerProduct(all, f.hiddenUpto);
    return { rows: all.filter((a) => ids.slice(f.offset, f.offset + f.limit).includes(a.id)), total: ids.length, changes };
  }
  async auditEntries(ids: number[]) {
    return this.state.audit.filter((a) => ids.includes(a.id));
  }
  async listProductBin(dealerIds?: string[]) {
    return this.state.productBin.filter((r) => !dealerIds || dealerIds.includes(r.dealer_id)).map((r) => ({ ...r }));
  }
  async saveProductBin(row: ProductBinRow) {
    this.state.productBin = [...this.state.productBin.filter((r) => r.request_id !== row.request_id), { ...row }];
  }
  async updateProductBinIf(requestId: string, deletedAt: string, patch: Partial<ProductBinRow>) {
    const row = this.state.productBin.find((r) => r.request_id === requestId && r.deleted_at === deletedAt);
    if (row) Object.assign(row, patch);
    return !!row;
  }
  async productBinDays() {
    return this.state.productBinDays;
  }
  async setProductBinDays(days: number) {
    this.state.productBinDays = days;
  }
  async countAudit(f: { eventTypes: string[]; sinceIso: string; dealerIds?: string[] }) {
    const out: Record<string, number> = {};
    for (const a of this.state.audit) if (f.eventTypes.includes(a.event_type) && a.created_at >= f.sinceIso && (!f.dealerIds || (!!a.dealer_id && f.dealerIds.includes(a.dealer_id)))) out[a.event_type] = (out[a.event_type] ?? 0) + 1;
    return out;
  }

  async insertSupportRequest(row: NewSupportRequest) {
    const request: SupportRequestRow = { ...row, id: uuid(), request_number: this.state.support.length + 1, status: "open", reply: null, created_at: this.ts(), updated_at: this.ts() };
    this.state.support.push(request);
    return { ...request };
  }
  async getSupportRequest(id: string) {
    const r = this.state.support.find((x) => x.id === id);
    return r ? { ...r } : null;
  }
  async updateSupportRequest(id: string, patch: Partial<Pick<SupportRequestRow, "status" | "reply">>) {
    const r = this.state.support.find((x) => x.id === id)!;
    Object.assign(r, patch, { updated_at: this.ts() });
    return { ...r };
  }
  async listSupportRequests(f: { dealerId?: string; onlyIds?: string[]; status?: SupportStatus | "unresolved"; byPriority?: boolean; offset: number; limit: number }) {
    const rank = (r: SupportRequestRow) => SUPPORT_PRIORITIES.indexOf(r.priority);
    const all = this.state.support
      .filter((r) => (!f.dealerId || r.dealer_id === f.dealerId) && (!f.onlyIds || f.onlyIds.includes(r.dealer_id)) && (!f.status || (f.status === "unresolved" ? r.status !== "resolved" : r.status === f.status)))
      .sort((a, b) => (f.byPriority ? rank(b) - rank(a) : 0) || b.request_number - a.request_number);
    return { rows: all.slice(f.offset, f.offset + f.limit).map((r) => ({ ...r })), total: all.length };
  }

  async insertProductRequest(row: NewProductRequest) {
    const request: ProductRequestRow = { ...row, id: uuid(), request_number: this.state.productRequests.length + 1, status: "pending", selling_price_paise: null, admin_note: null, removal_reason: null, odoo_template_id: null, published: false, last_error: null, created_at: this.ts(), updated_at: this.ts() };
    this.state.productRequests.push(request);
    return { ...request };
  }
  async getProductRequest(id: string) {
    const r = this.state.productRequests.find((x) => x.id === id);
    return r ? { ...r } : null;
  }
  async updateProductRequestIf(id: string, expected: { status: ProductRequestStatus; updatedAt: string }, patch: Partial<ProductRequestRow>) {
    const r = this.state.productRequests.find((x) => x.id === id && x.status === expected.status && x.updated_at === expected.updatedAt);
    if (!r) return null;
    Object.assign(r, patch, { updated_at: this.ts() });
    return { ...r };
  }
  async deleteProductRequestIf(id: string, expected: { status: ProductRequestStatus; updatedAt: string }) {
    const i = this.state.productRequests.findIndex((x) => x.id === id && x.status === expected.status && x.updated_at === expected.updatedAt);
    if (i >= 0) this.state.productRequests.splice(i, 1);
    return i >= 0;
  }
  async productRequestsByTemplate(templateIds: number[]) {
    return this.state.productRequests.filter((r) => r.odoo_template_id !== null && templateIds.includes(r.odoo_template_id)).map((r) => ({ ...r }));
  }
  async listProductRequests(f: { dealerId?: string; onlyIds?: string[]; status?: ProductRequestStatus; askedRemoval?: boolean; offset: number; limit: number }) {
    const all = this.state.productRequests
      .filter((r) => (!f.dealerId || r.dealer_id === f.dealerId) && (!f.onlyIds || f.onlyIds.includes(r.dealer_id)) && (!f.status || r.status === f.status) && (!f.askedRemoval || r.removal_reason !== null))
      .sort((a, b) => b.request_number - a.request_number);
    return { rows: all.slice(f.offset, f.offset + f.limit).map((r) => ({ ...r })), total: all.length };
  }

  async listOffers(dealerId: string) {
    return this.state.offers.filter((o) => o.dealer_id === dealerId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async insertOffer(row: Omit<OfferRow, "id" | "created_at">) {
    const offer: OfferRow = { ...row, id: uuid(), created_at: this.ts() };
    this.state.offers.push(offer);
    return offer;
  }
  async deleteOffer(dealerId: string, id: string) {
    this.state.offers = this.state.offers.filter((o) => !(o.dealer_id === dealerId && o.id === id));
  }

  async getAdminGrant(userId: string) {
    return this.state.grants.find((g) => g.auth_user_id === userId) ?? null;
  }
  async upsertAdminGrant(row: Omit<AdminGrantRow, "updated_at">) {
    const next: AdminGrantRow = { ...row, updated_at: this.ts() };
    const idx = this.state.grants.findIndex((g) => g.auth_user_id === row.auth_user_id);
    if (idx >= 0) this.state.grants[idx] = next;
    else this.state.grants.push(next);
    return next;
  }
  async accountNames(ids: string[]) {
    const out: Record<string, string> = {};
    for (const a of this.state.admins) if (ids.includes(a.id) && a.fullName) out[a.id] = a.fullName;
    return out;
  }
  async listAdminsByRole(role: string) {
    return this.state.admins.filter((a) => a.role === role).map((a) => ({ id: a.id, fullName: a.fullName }));
  }
}

// -------------------------------------------------------------------------------------------------
// Fake Odoo
// -------------------------------------------------------------------------------------------------

interface FakeProduct {
  templateId: number;
  name: string;
  sku: string;
  category: string;
  /** A real Odoo brand category (e.g. 25 = 4N). */
  company?: { id: number; name: string };
  publicPrice: number;
  published: boolean;
  variants: { variantId: number; sku: string; attrs: { attribute: string; value: string }[] }[];
  /** Extra gallery images beyond the primary — default 2; 0 simulates a product with no real
   * Odoo gallery (the "fallback, not a broken image" case). */
  galleryCount?: number;
}

const GST_18 = { id: 1, amount: 18, amount_type: "percent" as const, price_include: false };

export const FAKE_CATALOGUE: FakeProduct[] = [
  { templateId: 101, name: "Maruti Baleno Floor Mats", sku: "MAT-BAL", category: "Car Mats", publicPrice: 5000, published: true, variants: [{ variantId: 1011, sku: "MAT-BAL-BLK", attrs: [{ attribute: "Colour", value: "Black" }] }, { variantId: 1012, sku: "MAT-BAL-BEI", attrs: [{ attribute: "Colour", value: "Beige" }] }] },
  { templateId: 102, name: "LED Headlamp Set H4", sku: "LED-H4", category: "Lighting", publicPrice: 8000, published: true, variants: [{ variantId: 1021, sku: "LED-H4", attrs: [] }] },
  { templateId: 103, name: "Premium Leather Seat Cover (Creta)", sku: "SC-CRE", category: "Seat Covers", publicPrice: 12000, published: true, variants: [{ variantId: 1031, sku: "SC-CRE", attrs: [] }] },
  { templateId: 104, name: "Bike Handle Grips Pair", sku: "HG-PR", category: "Handle Grips", publicPrice: 650, published: true, variants: [{ variantId: 1041, sku: "HG-PR-RED", attrs: [{ attribute: "Colour", value: "Red" }] }, { variantId: 1042, sku: "HG-PR-BLK", attrs: [{ attribute: "Colour", value: "Black" }] }] },
  { templateId: 105, name: "Car Dash Camera 4K", sku: "DC-4K", category: "Electronics", publicPrice: 9500, published: true, variants: [{ variantId: 1051, sku: "DC-4K", attrs: [] }] },
  { templateId: 106, name: "Microfibre Cleaning Kit", sku: "CK-MF", category: "Car Care", publicPrice: 799, published: true, variants: [{ variantId: 1061, sku: "CK-MF", attrs: [] }], galleryCount: 0 },
  { templateId: 107, name: "Alloy Wheel Cleaner 1L", sku: "WC-1L", category: "Car Care", publicPrice: 450, published: true, variants: [{ variantId: 1071, sku: "WC-1L", attrs: [] }] },
  { templateId: 108, name: "Steering Wheel Cover", sku: "SW-CV", category: "Interior", publicPrice: 1200, published: true, variants: [{ variantId: 1081, sku: "SW-CV", attrs: [] }] },
  { templateId: 109, name: "Discontinued Spoiler", sku: "SP-OLD", category: "Exterior", publicPrice: 3000, published: false, variants: [{ variantId: 1091, sku: "SP-OLD", attrs: [] }] },
];

export class FakeOdoo implements OdooPort {
  products: FakeProduct[] = FAKE_CATALOGUE.map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v })) }));
  down = false;
  partners = new Map<string, number>();
  quotations: { id: number; name: string; state: string; partnerId: number; ref: string; amountTotal: number; lines: { variantId: number; quantity: number; unitPrice: number }[] }[] = [];
  /** Test hook: when true the fake store tracks inventory and `stock` decides in/out of stock. */
  inventoryTracked = false;
  stock = new Map<number, number>();
  nextId = 5000;
  /** Test hooks. */
  setTaxes: typeof GST_18[] = [GST_18];

  private guard(): void {
    if (this.down) throw new Error("Odoo is unreachable");
  }
  private toInfo(p: FakeProduct, v: FakeProduct["variants"][number]): OdooVariantInfo {
    return {
      variantId: v.variantId,
      templateId: p.templateId,
      name: v.attrs.length ? `${p.name} (${v.attrs.map((a) => a.value).join(", ")})` : p.name,
      sku: v.sku,
      publicPricePaise: Math.round(p.publicPrice * 100),
      purchasable: p.published,
      taxes: this.setTaxes.map((t) => ({ ...t })),
      attributes: v.attrs,
      inventoryTracked: this.inventoryTracked,
      inStock: this.inventoryTracked ? (this.stock.get(v.variantId) ?? 0) > 0 : undefined,
    };
  }
  async getVariantInfo(variantIds: number[]) {
    this.guard();
    const out = new Map<number, OdooVariantInfo>();
    for (const p of this.products) for (const v of p.variants) if (variantIds.includes(v.variantId)) out.set(v.variantId, this.toInfo(p, v));
    return out;
  }
  private mediaFor(p: FakeProduct): OdooProductMediaItem[] {
    const count = p.galleryCount ?? 2;
    const media: OdooProductMediaItem[] = [{ id: `${p.templateId}-primary`, url: `https://fake-odoo.test/media/${p.templateId}/primary.jpg`, alt: p.name }];
    for (let i = 1; i <= count; i++) media.push({ id: `${p.templateId}-gallery-${i}`, url: `https://fake-odoo.test/media/${p.templateId}/gallery-${i}.jpg`, alt: `${p.name} photo ${i + 1}` });
    return media;
  }
  async searchProducts(q: { text?: string; templateIds?: number[]; excludeTemplateIds?: number[]; offset: number; limit: number; detail?: boolean }) {
    this.guard();
    const all = this.products.filter((p) => p.published && (!q.templateIds || q.templateIds.includes(p.templateId)) && !(q.excludeTemplateIds ?? []).includes(p.templateId) && matchesSearch([p.name, p.sku, ...p.variants.map((v) => v.sku)], q.text));
    const items: OdooProductSummary[] = all.slice(q.offset, q.offset + q.limit).map((p) => ({
      templateId: p.templateId,
      name: p.name,
      sku: p.sku,
      imageUrl: null,
      categories: [p.category],
      description: `${p.name} — genuine accessory.`,
      media: q.detail ? this.mediaFor(p) : undefined,
      variants: p.variants.map((v) => this.toInfo(p, v)),
    }));
    return { items, total: all.length };
  }
  async templateCategories(templateIds: number[]) {
    this.guard();
    const out = new Map<number, { id: number; name: string; company?: boolean }[]>();
    const ids = new Map<string, number>();
    for (const p of this.products) {
      if (!ids.has(p.category)) ids.set(p.category, 100 + ids.size);
      if (templateIds.includes(p.templateId)) out.set(p.templateId, [{ id: ids.get(p.category)!, name: p.category }, ...(p.company ? [{ ...p.company, company: true }] : [])]);
    }
    return out;
  }
  async findVariantsBySku(skus: string[]) {
    this.guard();
    const out = new Map<string, OdooVariantInfo[]>();
    for (const sku of skus) {
      const hits: OdooVariantInfo[] = [];
      for (const p of this.products) for (const v of p.variants) if (v.sku.toLowerCase() === sku.toLowerCase()) hits.push(this.toInfo(p, v));
      // Template-level reference: matches every variant of that template (ambiguous if several).
      if (hits.length === 0) for (const p of this.products) if (p.sku.toLowerCase() === sku.toLowerCase()) hits.push(...p.variants.map((v) => this.toInfo(p, v)));
      out.set(sku, hits);
    }
    return out;
  }
  async ensurePartner(dealer: DealerRow) {
    this.guard();
    const existing = this.partners.get(dealer.dealer_code);
    if (existing) return existing;
    const id = this.nextId++;
    this.partners.set(dealer.dealer_code, id);
    return id;
  }
  async createQuotation(args: { partnerId: number; clientOrderRef: string; lines: { variantId: number; quantity: number; unitPrice: number }[] }) {
    this.guard();
    const id = this.nextId++;
    const name = `S${String(id).padStart(5, "0")}`;
    // Like Odoo's amount_total: the lines plus tax (the fake's taxes are tax-excluded percent taxes).
    const rate = this.setTaxes.reduce((sum, t) => sum + t.amount, 0) / 100;
    const amountTotal = Math.round(args.lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0) * (1 + rate) * 100) / 100;
    this.quotations.push({ id, name, state: "draft", partnerId: args.partnerId, ref: args.clientOrderRef, amountTotal, lines: args.lines });
    return { saleOrderId: id, name, amountTotal };
  }
  async getOrderStates(ids: number[]) {
    this.guard();
    return new Map(this.quotations.filter((q) => ids.includes(q.id)).map((q) => [q.id, { state: q.state, amountTotalPaise: Math.round(q.amountTotal * 100) }]));
  }
  async confirmOrder(saleOrderId: number) {
    this.guard();
    const q = this.quotations.find((x) => x.id === saleOrderId);
    if (!q) throw new Error(`Odoo order ${saleOrderId} was not found after the action`);
    q.state = "sale";
    return { state: q.state, amountTotalPaise: Math.round(q.amountTotal * 100) };
  }
  async cancelOrder(saleOrderId: number) {
    this.guard();
    const q = this.quotations.find((x) => x.id === saleOrderId);
    if (!q) throw new Error(`Odoo order ${saleOrderId} was not found after the action`);
    q.state = "cancel";
    return { state: q.state, amountTotalPaise: Math.round(q.amountTotal * 100) };
  }
  /** Test hook: set `deliveries.set(saleOrderId, [{...}, ...])` to simulate real stock.picking(s) —
   * an array supports partial/multi-shipment fixtures. Absent/empty = no picking yet, never a
   * fabricated Shipped/Delivered state. */
  deliveries = new Map<number, DeliveryInfo[]>();
  async getDelivery(saleOrderId: number) {
    this.guard();
    return this.deliveries.get(saleOrderId) ?? [];
  }
  async productOptions() {
    this.guard();
    return { brands: [{ id: 25, name: "4N" }, { id: 38, name: "SONY" }], types: [{ id: 59, name: "CAR MATS" }, { id: 17, name: "CAR CARE" }] };
  }
  created: NewOdooProduct[] = [];
  async createProduct(args: NewOdooProduct) {
    this.guard();
    const again = this.created.findIndex((x) => x.reference === args.reference);
    if (again < 0) this.created.push(args);
    const templateId = 900 + (again < 0 ? this.created.length : again + 1);
    if (again < 0) this.states.set(templateId, { active: true, published: args.publish });
    return { templateId, photosFailed: 0, published: args.publish };
  }
  /** Test hook: change or delete an entry to act like someone working in Odoo itself. */
  states = new Map<number, { active: boolean; published: boolean }>();
  openOrders = 0;
  async productStates(templateIds: number[]) {
    this.guard();
    return new Map(templateIds.flatMap((id) => {
      const listed = this.products.find((p) => p.templateId === id);
      const state = this.states.get(id) ?? (listed && { active: true, published: listed.published });
      return state ? [[id, { ...state }] as const] : [];
    }));
  }
  async allWebsiteProducts() {
    const of = async (state?: WebsiteProductState) => (await this.websiteProducts({ state, offset: 0, limit: 1000 })).items;
    return [...(await of()), ...(await of("archived"))];
  }
  async websiteProducts(q: { text?: string; state?: WebsiteProductState; templateId?: number; offset: number; limit: number }) {
    this.guard();
    const all = [
      ...this.products.map((p) => ({ templateId: p.templateId, name: p.name, sku: p.sku, price: p.publicPrice, ...(this.states.get(p.templateId) ?? { active: true, published: p.published }) })),
      ...this.created.map((p, i) => ({ templateId: 901 + i, name: p.name, sku: p.sku, price: p.sellingPricePaise / 100, ...this.states.get(901 + i) })).filter((p) => p.active !== undefined),
    ]
      .map((p): WebsiteProduct => ({ templateId: p.templateId, name: p.name, sku: p.sku, pricePaise: Math.round(p.price * 100), imageUrl: null, vehicle: null, brand: null, variants: 1, state: !p.active ? "archived" : p.published ? "live" : "hidden" }))
      .filter((p) => (q.templateId ? p.templateId === q.templateId : q.state ? p.state === q.state : p.state !== "archived") && matchesSearch([p.name, p.sku], q.text));
    return { items: all.slice(q.offset, q.offset + q.limit), total: all.length };
  }
  async setProductState(templateId: number, state: { active: boolean; published: boolean }) {
    this.guard();
    this.states.set(templateId, state);
  }
  async openOrderCount() {
    this.guard();
    return this.openOrders;
  }
}

export class FakePhotos implements PhotoPort {
  files = new Map<string, Uint8Array>();
  async save(path: string, bytes: Uint8Array) {
    this.files.set(path, bytes);
  }
  async urls(paths: string[]) {
    return new Map(paths.filter((p) => this.files.has(p)).map((p) => [p, `https://photos.test/${p}`]));
  }
  async readBase64(path: string) {
    const bytes = this.files.get(path);
    if (!bytes) throw new Error("A photo is missing");
    return btoa(String.fromCharCode(...bytes));
  }
  async remove(paths: string[]) {
    paths.forEach((p) => this.files.delete(p));
  }
}

export class FakeAuth implements AuthPort {
  users = new Map<string, string>();
  invites: { email: string; at: string; portalSlug: string | null; portalSite: string | null }[] = [];
  resets: string[] = [];
  revoked: string[][] = [];
  async inviteDealerUser(email: string, meta?: { portalSlug?: string | null; portalSite?: string }) {
    const key = email.toLowerCase();
    const existing = this.users.has(key);
    if (!existing) this.users.set(key, uuid());
    this.invites.push({ email: key, at: new Date().toISOString(), portalSlug: meta?.portalSlug ?? null, portalSite: meta?.portalSite ?? null });
    return { authUserId: this.users.get(key)!, existing };
  }
  whatsappLinks: string[] = [];
  async createAccessLink(authUserId: string) {
    this.whatsappLinks.push(authUserId);
    const tokenHash = `one-time-${this.whatsappLinks.length}`;
    return { tokenHash, url: `https://portal.example.test/reset-password?type=recovery&token_hash=${tokenHash}` };
  }
  async updateDealerIdentity(authUserId: string, email: string) {
    const prior = [...this.users.entries()].find(([, id]) => id === authUserId);
    if (!prior) throw new DealerError("NOT_FOUND", "Dealer login account could not be found");
    const key = email.toLowerCase();
    const conflict = this.users.get(key);
    if (conflict && conflict !== authUserId) throw new DealerError("CONFLICT", "That email is already used by another account");
    this.users.delete(prior[0]);
    this.users.set(key, authUserId);
  }
  mobileLogins: string[] = [];
  async createMobileLogin(email: string) {
    const key = email.toLowerCase();
    if (this.users.has(key)) throw new DealerError("CONFLICT", "This mobile number already has an account. Contact support to free it.");
    this.users.set(key, uuid());
    this.mobileLogins.push(key);
    return { authUserId: this.users.get(key)! };
  }
  async sendPasswordReset(email: string) {
    this.resets.push(email.toLowerCase());
  }
  async revokeSessions(authUserIds: string[]) {
    this.revoked.push(authUserIds);
  }
}

export class RecordingNotifier implements NotifierPort {
  whatsapp: { phone: string; contactName: string; dealerName: string; purpose: "invite" | "reset" }[] = [];
  whatsappConnected = true;
  whatsappConfigured(_purpose: "invite" | "reset") { return this.whatsappConnected; }
  async sendWhatsAppAccess(args: { phone: string; contactName: string; dealerName: string; purpose: "invite" | "reset"; tokenHash: string }) {
    const { tokenHash: _tokenHash, ...safeArgs } = args;
    this.whatsapp.push(safeArgs);
  }
  support: { event: "requested" | "answered"; subject: string }[] = [];
  async supportRequested(args: { request: SupportRequestRow }) {
    this.support.push({ event: "requested", subject: args.request.subject });
  }
  async supportAnswered(args: { request: SupportRequestRow }) {
    this.support.push({ event: "answered", subject: args.request.subject });
  }
  products: { event: string; name: string }[] = [];
  async productSubmitted(args: { request: ProductRequestRow }) {
    this.products.push({ event: "submitted", name: args.request.name });
  }
  async productRemovalAsked(args: { request: ProductRequestRow }) {
    this.products.push({ event: "removal asked", name: args.request.name });
  }
  async productDecision(args: { request: ProductRequestRow; outcome: string }) {
    this.products.push({ event: args.outcome, name: args.request.name });
  }
  sent: { orderNumber: string; dealer: string }[] = [];
  decisions: { orderNumber: string; dealer: string; decision: "accepted" | "rejected"; reason?: string | null }[] = [];
  async orderPlaced(args: { dealer: DealerRow; order: OrderRow }) {
    this.sent.push({ orderNumber: args.order.order_number, dealer: args.dealer.display_name });
  }
  async orderDecision(args: { dealer: DealerRow; order: OrderRow; decision: "accepted" | "rejected"; reason?: string | null }) {
    this.decisions.push({ orderNumber: args.order.order_number, dealer: args.dealer.display_name, decision: args.decision, reason: args.reason });
  }
}

/** A Razorpay stand-in for tests: hands out order ids and accepts only the signature `FakePayments.sign` makes. */
export class FakePayments implements PaymentPort {
  isConfigured = true;
  /** Razorpay orders created so far, in order. */
  orders: { razorpayOrderId: string; amountPaise: number; receipt: string; notes: Record<string, string> }[] = [];
  configured() {
    return this.isConfigured;
  }
  keyId() {
    return "rzp_test_fake";
  }
  async createOrder(args: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    const razorpayOrderId = `order_FAKE${String(this.orders.length + 1).padStart(3, "0")}`;
    this.orders.push({ razorpayOrderId, ...args });
    return { razorpayOrderId };
  }
  async verifySignature(a: { razorpayOrderId: string; razorpayPaymentId: string; signature: string }) {
    return a.signature === FakePayments.sign(a.razorpayOrderId, a.razorpayPaymentId);
  }
  static sign(razorpayOrderId: string, razorpayPaymentId: string) {
    return `signed(${razorpayOrderId}|${razorpayPaymentId})`;
  }
}

export class RecordingRealtime implements RealtimePort {
  published: { channel: string; event: string; payload: Record<string, unknown> }[] = [];
  async publish(channel: string, event: string, payload: Record<string, unknown>) {
    this.published.push({ channel, event, payload });
  }
}
