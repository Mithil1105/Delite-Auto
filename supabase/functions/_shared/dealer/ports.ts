// supabase/functions/_shared/dealer/ports.ts
//
// The seams between the dealer engine (all business rules) and the outside world. The engine only
// ever talks to these interfaces, which is what lets one engine run against Postgres+Odoo in the
// Edge Functions, against in-memory fakes in Vitest, and against the same fakes in the browser demo.

import type { PortalSite } from "./portalAddress.ts";
import type { PublishPlan } from "./pricing.ts";
import type { ProductRequestRow, ProductBinRow, ProductRequestStatus, ProductVehicle, WebsiteProduct, WebsiteProductState, SupportRequestRow, SupportStatus,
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

export interface DealerStats {
  assignedCount: number;
  lastOrderAt: string | null;
  lastLoginAt: string | null;
  ownerEmail: string | null;
  /** The dealer's most recent order still awaiting an admin decision (status = quotation), for the
   * Dealers list "Order alerts" column. Null = no new orders. */
  pendingOrder: { id: string; orderNumber: string; status: OrderStatus } | null;
}

export interface DealerAccount {
  user: DealerUserRow | null;
  dealer: DealerRow | null;
}

export type NewDealer = Omit<DealerRow, "id" | "created_at" | "updated_at">;
export type NewRule = Omit<PriceRuleRow, "id" | "created_at" | "updated_at" | "version">;
export type NewAccess = Omit<AccessRow, "id" | "updated_at">;
export type NewOrder = Omit<OrderRow, "id" | "order_number" | "created_at" | "updated_at">;
export type NewOrderItem = Omit<OrderItemRow, "id" | "order_id">;
export type NewAudit = Omit<AuditRow, "id" | "created_at">;
export type NewOnlinePayment = Pick<OnlinePaymentRow, "dealer_id" | "dealer_order_id" | "amount_paise" | "razorpay_order_id" | "started_by">;
export type NewSupportRequest = Omit<SupportRequestRow, "id" | "request_number" | "status" | "reply" | "created_at" | "updated_at">;
/** What the dealer fills in. */
export type ProductRequestFields = Pick<ProductRequestRow, "name" | "description" | "sku" | "barcode" | "vehicle" | "brand_id" | "brand_name" | "type_id" | "type_name" | "fits" | "dealer_price_paise" | "gst_rate" | "hsn_code" | "quantity" | "weight_grams" | "photos">;
export type NewProductRequest = ProductRequestFields & Pick<ProductRequestRow, "dealer_id" | "created_by">;

export interface DealerRepo {
  listDealers(f: { search?: string; status?: DealerStatus; offset: number; limit: number; sortBy?: "name" | "status" | "code" | "created" | "updated"; sortDir?: "asc" | "desc"; onlyIds?: string[] }): Promise<{ rows: DealerRow[]; total: number }>;
  getDealer(id: string): Promise<DealerRow | null>;
  getDealers(ids: string[]): Promise<DealerRow[]>;
  getDealerBySlug(slug: string): Promise<DealerRow | null>;
  insertDealer(row: NewDealer): Promise<DealerRow>;
  updateDealer(id: string, patch: Partial<DealerRow>): Promise<DealerRow>;
  dealerStats(ids: string[]): Promise<Map<string, DealerStats>>;
  getBranding(dealerId: string): Promise<BrandingRow | null>;
  getBrandings(dealerIds: string[]): Promise<BrandingRow[]>;
  upsertBranding(dealerId: string, patch: Partial<Omit<BrandingRow, "dealer_id" | "updated_at">>): Promise<BrandingRow>;

  listDealerUsers(dealerId: string): Promise<DealerUserRow[]>;
  getDealerUserByAuthId(authUserId: string): Promise<DealerUserRow | null>;
  /** The user and their dealer in one question. */
  getDealerAccount(authUserId: string): Promise<DealerAccount>;
  getDealerUserByPhone(phone: string): Promise<DealerUserRow | null>;
  getDealerUserByEmail(email: string): Promise<DealerUserRow | null>;
  insertDealerUser(row: Omit<DealerUserRow, "id">): Promise<DealerUserRow>;
  updateDealerUser(id: string, patch: Partial<DealerUserRow>): Promise<DealerUserRow>;
  /** Move "invited" to "active" in one step. Null when another request already did it. */
  activateDealer(id: string): Promise<DealerRow | null>;
  activateDealerUser(id: string, at: string): Promise<DealerUserRow | null>;

  listAccess(dealerId: string): Promise<AccessRow[]>;
  /** Upsert keyed by (dealer_id, odoo_variant_id). */
  upsertAccess(rows: NewAccess[]): Promise<void>;
  deleteAccess(dealerId: string, variantIds: number[]): Promise<void>;

  listRules(dealerId: string, opts?: { statuses?: PriceStatus[]; variantIds?: number[] }): Promise<PriceRuleRow[]>;
  insertRule(row: NewRule): Promise<PriceRuleRow>;
  /** Only ever deletes DRAFT rules (published history is immutable). */
  deleteDraftRules(dealerId: string, ids: string[]): Promise<void>;
  /**
   * Many drafts (and optionally product assignments / MOQ changes) in ONE call and ONE transaction, all or
   * nothing. A draft replaces the dealer's earlier draft for the same product and tier. Never loop
   * insertRule for a file or a bulk change: each call is a round trip to the database. Returns the new
   * drafts so the caller can audit them.
   */
  saveDraftBatch(dealerId: string, batch: { access: NewAccess[]; drafts: NewRule[] }): Promise<{ id: string; variantId: number; minQty: number }[]>;
  applyPricePlan(dealerId: string, plan: PublishPlan): Promise<void>;

  listCart(dealerId: string): Promise<CartItemRow[]>;
  upsertCartItem(dealerId: string, variantId: number, quantity: number, quotedPricePaise: number | null): Promise<void>;
  setCartQuotedPrices(dealerId: string, prices: Map<number, number>): Promise<void>;
  deleteCartItem(dealerId: string, variantId: number): Promise<void>;
  /** Many cart lines in one call. */
  deleteCartItems(dealerId: string, variantIds: number[]): Promise<void>;
  clearCart(dealerId: string): Promise<void>;

  /** Returns the existing order when (dealer_id, idempotency_key) already exists (created=false). */
  insertOrder(order: NewOrder, items: NewOrderItem[]): Promise<{ order: OrderRow; created: boolean }>;
  getOrder(id: string): Promise<OrderRow | null>;
  getOrderByKey(dealerId: string, key: string): Promise<OrderRow | null>;
  /** `forAdminList` leaves out orders the admin deleted; the dealer always sees all of theirs. */
  listOrders(f: { forAdminList?: boolean; dealerId?: string; dealerIds?: string[]; status?: OrderStatus; offset: number; limit: number }): Promise<{ rows: OrderRow[]; total: number }>;
  /** Orders stored in Delite but not yet created in Odoo, oldest first. */
  listPendingSync(limit: number, dealerIds?: string[]): Promise<OrderRow[]>;
  /** Sum of totals of orders that are still open (pending_sync / quotation / confirmed) — drives the credit limit. */
  sumOpenOrders(dealerId: string): Promise<number>;
  /** Line items of non-cancelled orders since `sinceIso` — drives dealer spend insights. */
  listInsightItems(dealerId: string, sinceIso: string): Promise<InsightItem[]>;
  listOrderItems(orderId: string): Promise<OrderItemRow[]>;
  updateOrder(id: string, patch: Partial<OrderRow>): Promise<OrderRow>;
  /** Atomic conditional update (`WHERE id = ? AND status = ?`) — returns null if the order no longer
   * has `expectedStatus` (changed concurrently), so a duplicate/overlapping accept or reject never
   * silently double-applies. Used by orders.accept / orders.reject. */
  updateOrderIfStatus(id: string, expectedStatus: OrderStatus, patch: Partial<OrderRow>): Promise<OrderRow | null>;
  /** Marks an order paid only if it isn't already: `WHERE id = ? AND payment_received_at IS NULL`. Null when it already
   * was, so a browser confirmation and a Razorpay webhook that arrive together can never both unlock it. */
  updateOrderIfUnpaid(id: string, patch: Partial<OrderRow>): Promise<OrderRow | null>;
  insertOnlinePayment(row: NewOnlinePayment): Promise<OnlinePaymentRow>;
  getOnlinePaymentByRazorpayOrder(razorpayOrderId: string): Promise<OnlinePaymentRow | null>;
  /** Newest first. */
  listOnlinePayments(dealerOrderId: string): Promise<OnlinePaymentRow[]>;
  /** Only while it is still in one of the `from` states. Null when it has moved on (another request got there first). */
  updateOnlinePaymentIf(id: string, from: OnlinePaymentStatus[], patch: Partial<OnlinePaymentRow>): Promise<OnlinePaymentRow | null>;
  countOrdersByStatus(dealerId: string): Promise<Record<string, number>>;
  /** Dealers (within `dealerIds`, or every dealer when omitted) that currently have at least one
   * order awaiting an admin decision (status = quotation) — for the Dealers list order-status filter. */
  dealerIdsWithPendingOrders(dealerIds?: string[]): Promise<Set<string>>;
  /** Count of orders awaiting an admin decision (status = quotation), scoped to `dealerIds` when
   * given — drives the admin sidebar "Dealers" badge. */
  countOrdersAwaitingDecision(dealerIds?: string[]): Promise<number>;

  appendAudit(entry: NewAudit): Promise<void>;
  /** Several entries in one call. */
  appendAuditBatch(entries: NewAudit[]): Promise<void>;
  listAudit(f: {
    dealerId: string;
    offset: number;
    limit: number;
    /** e.g. "order" — matches event types like "order.accepted" (event_type LIKE 'order.%'). */
    category?: string;
    entity?: string;
    entityId?: string;
    fromIso?: string;
    toIso?: string;
    /** Free-text match against the event type (e.g. "reject"). */
    search?: string;
    /** Leaves out everything about this kind of thing. */
    exceptEntity?: string;
  }): Promise<{ rows: AuditRow[]; total: number }>;
  /** Newest first, across dealers. `search` matches the product name, or its number such as PRD-00012 or 12.
   * `perProduct`: only the newest entry of each product; `changes` says how many it has, by product. There,
   * `hiddenUpto` leaves out a product's entries up to that id. */
  listProductHistory(f: { events: string[]; dealerIds?: string[]; requestId?: string; search?: string; fromIso?: string; toIso?: string; perProduct?: boolean; hiddenUpto?: Map<string, number>; offset: number; limit: number }): Promise<{ rows: AuditRow[]; total: number; changes?: Record<string, number> }>;
  auditEntries(ids: number[]): Promise<AuditRow[]>;
  /** Every product whose history was deleted at some time, in the bin or gone for good. */
  listProductBin(dealerIds?: string[]): Promise<ProductBinRow[]>;
  saveProductBin(row: ProductBinRow): Promise<void>;
  /** Only while it is in the bin since `deletedAt`. False when it was restored or deleted again meanwhile. */
  updateProductBinIf(requestId: string, deletedAt: string, patch: Partial<ProductBinRow>): Promise<boolean>;
  productBinDays(): Promise<number>;
  setProductBinDays(days: number): Promise<void>;
  countAudit(f: { eventTypes: string[]; sinceIso: string; dealerIds?: string[] }): Promise<Record<string, number>>;

  listOffers(dealerId: string): Promise<OfferRow[]>;
  insertOffer(row: Omit<OfferRow, "id" | "created_at">): Promise<OfferRow>;
  deleteOffer(dealerId: string, id: string): Promise<void>;

  insertSupportRequest(row: NewSupportRequest): Promise<SupportRequestRow>;
  getSupportRequest(id: string): Promise<SupportRequestRow | null>;
  updateSupportRequest(id: string, patch: Partial<Pick<SupportRequestRow, "status" | "reply">>): Promise<SupportRequestRow>;
  /** Newest first for one dealer; across dealers the most urgent first. `unresolved` = open or in progress. */
  listSupportRequests(f: { dealerId?: string; onlyIds?: string[]; status?: SupportStatus | "unresolved"; byPriority?: boolean; offset: number; limit: number }): Promise<{ rows: SupportRequestRow[]; total: number }>;

  insertProductRequest(row: NewProductRequest): Promise<ProductRequestRow>;
  getProductRequest(id: string): Promise<ProductRequestRow | null>;
  /** Only if it still has this status and version. Null when someone else changed it first. */
  updateProductRequestIf(id: string, expected: { status: ProductRequestStatus; updatedAt: string }, patch: Partial<ProductRequestRow>): Promise<ProductRequestRow | null>;
  /** Same rule as above. False when someone else changed it first. */
  deleteProductRequestIf(id: string, expected: { status: ProductRequestStatus; updatedAt: string }): Promise<boolean>;
  /** The requests these Odoo products came from. */
  productRequestsByTemplate(templateIds: number[]): Promise<ProductRequestRow[]>;
  /** Newest first. */
  listProductRequests(f: { dealerId?: string; onlyIds?: string[]; status?: ProductRequestStatus; askedRemoval?: boolean; offset: number; limit: number }): Promise<{ rows: ProductRequestRow[]; total: number }>;

  getAdminGrant(userId: string): Promise<AdminGrantRow | null>;
  upsertAdminGrant(row: Omit<AdminGrantRow, "updated_at">): Promise<AdminGrantRow>;
  /** Admin accounts holding `role` (for the grants screen). */
  listAdminsByRole(role: string): Promise<{ id: string; fullName: string | null }[]>;
  /** Full name, else email, for each account id that has either. */
  accountNames(ids: string[]): Promise<Record<string, string>>;
}

export interface OdooPort {
  /** Live facts per variant id; ids Odoo doesn't know are simply absent from the map. */
  getVariantInfo(variantIds: number[]): Promise<Map<number, OdooVariantInfo>>;
  /**
   * Published/sellable products only. `templateIds` restricts the search server-side (scoping).
   * `detail` requests the extra fields (e.g. description) a single-product page needs — list
   * pages omit it to keep the common-case payload/Odoo-field-read lightweight (perf pass).
   */
  searchProducts(q: { text?: string; templateIds?: number[]; excludeTemplateIds?: number[]; offset: number; limit: number; detail?: boolean }): Promise<{ items: OdooProductSummary[]; total: number }>;
  /** Public categories per product template (one batched read) — for the dealer's category navigation. */
  templateCategories(templateIds: number[]): Promise<Map<number, { id: number; name: string; company?: boolean }[]>>;
  findVariantsBySku(skus: string[]): Promise<Map<string, OdooVariantInfo[]>>;
  ensurePartner(dealer: DealerRow): Promise<number>;
  createQuotation(args: {
    partnerId: number;
    clientOrderRef: string;
    lines: { variantId: number; quantity: number; unitPrice: number }[];
    note?: string;
  }): Promise<{ saleOrderId: number; name: string; amountTotal: number }>;
  getOrderStates(ids: number[]): Promise<Map<number, { state: string; amountTotalPaise: number }>>;
  /** Confirms a draft/sent quotation (`sale.order.action_confirm`) — moves it to Odoo's "sale" state. */
  confirmOrder(saleOrderId: number): Promise<{ state: string; amountTotalPaise: number }>;
  /** Cancels a quotation (`sale.order.action_cancel`) — moves it to Odoo's "cancel" state. */
  cancelOrder(saleOrderId: number): Promise<{ state: string; amountTotalPaise: number }>;
  /** Real fulfillment facts from EVERY stock.picking on the order — one entry per shipment, so a
   * partial delivery (some lines shipped, some still packing) is never collapsed into a single
   * "best" record. Empty array = no picking yet. Best-effort — a failure here must never fail an
   * order read. */
  getDelivery(saleOrderId: number): Promise<DeliveryInfo[]>;
  /** The website's brands and product types, from Odoo's own category list. */
  productOptions(): Promise<{ brands: { id: number; name: string }[]; types: { id: number; name: string }[] }>;
  /** Creates one product. `reference` makes a repeat after a lost answer return the first product, not a second one. */
  createProduct(args: NewOdooProduct): Promise<{ templateId: number; photosFailed: number; published: boolean }>;
  /** Archived products included. An id that is missing from the answer was deleted in Odoo. */
  productStates(templateIds: number[]): Promise<Map<number, { active: boolean; published: boolean }>>;
  /** What can be sold, also hidden and archived products. Without `state`: live and hidden ones. */
  websiteProducts(q: { text?: string; state?: WebsiteProductState; templateId?: number; offset: number; limit: number }): Promise<{ items: WebsiteProduct[]; total: number }>;
  allWebsiteProducts(): Promise<WebsiteProduct[] | null>;
  /** Archives or brings back a product, never deletes one: old orders and bills need it. */
  setProductState(templateId: number, state: { active: boolean; published: boolean }): Promise<void>;
  /** Orders and quotations with this product that are not fully delivered or cancelled. */
  openOrderCount(templateId: number): Promise<number>;
}

export interface NewOdooProduct {
  reference: string;
  internalNote: string;
  name: string;
  description: string;
  sellingPricePaise: number;
  sku: string | null;
  barcode: string | null;
  hsnCode: string | null;
  weightGrams: number | null;
  vehicle: ProductVehicle;
  categoryIds: number[];
  /** Base64; the first is the main photo. */
  photos: string[];
  publish: boolean;
}

/** Private storage for photos of products waiting for approval. */
export interface PhotoPort {
  save(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** Short-lived links by path. */
  urls(paths: string[]): Promise<Map<string, string>>;
  readBase64(path: string): Promise<string>;
  remove(paths: string[]): Promise<void>;
}

export interface AuthPort {
  /** Creates (or finds) the auth user and emails a single-use, expiring invite/setup link. */
  inviteDealerUser(email: string, meta: { dealerCode: string; displayName: string; portalSlug?: string | null; portalSite?: PortalSite }): Promise<{ authUserId: string; existing: boolean }>;
  /** A one-use set-password link (and its token, for the WhatsApp template button). Sends nothing. */
  createAccessLink(authUserId: string, portalSlug?: string | null, portalSite?: PortalSite): Promise<{ tokenHash: string; url: string }>;
  /** Updates the Auth login email and mobile metadata for an existing dealer user. */
  updateDealerIdentity(authUserId: string, email: string, mobile: string | null): Promise<void>;
  /** Creates a confirmed login with NO password for a mobile-only user. Refuses one that already exists. */
  createMobileLogin(email: string, meta: { dealerCode: string; displayName: string; mobile: string }): Promise<{ authUserId: string }>;
  /** Single-use password reset email (spec §3.1 / FR-01). */
  sendPasswordReset(email: string, portalSlug?: string | null, portalSite?: PortalSite): Promise<void>;
  /** Ends every Supabase session of these users (refresh tokens deleted) — spec FR-01 "session revoke". */
  revokeSessions(authUserIds: string[]): Promise<void>;
}

export interface NotifierPort {
  whatsappConfigured(purpose: "invite" | "reset"): boolean;
  sendWhatsAppAccess(args: { phone: string; contactName: string; dealerName: string; purpose: "invite" | "reset"; tokenHash: string }): Promise<void>;
  orderPlaced(args: { dealer: DealerRow; order: OrderRow; items: OrderItemRow[] }): Promise<void>;
  /** Tells the dealer their order was accepted or rejected (with the admin's reason, if rejected). */
  orderDecision(args: { dealer: DealerRow; order: OrderRow; decision: "accepted" | "rejected"; reason?: string | null }): Promise<void>;
  /** Tells Delite about a new support request. */
  supportRequested(args: { dealer: DealerRow; request: SupportRequestRow }): Promise<void>;
  /** Tells the dealer Delite replied or resolved it. */
  supportAnswered(args: { dealer: DealerRow; request: SupportRequestRow }): Promise<void>;
  /** Tells Delite a dealer sent a product for approval. */
  productSubmitted(args: { dealer: DealerRow; request: ProductRequestRow }): Promise<void>;
  /** Tells Delite a dealer wants an approved product taken off the website. */
  productRemovalAsked(args: { dealer: DealerRow; request: ProductRequestRow }): Promise<void>;
  /** Tells the dealer what Delite decided. `outcome` finishes the sentence "Your product was ...". */
  productDecision(args: { dealer: DealerRow; request: ProductRequestRow; outcome: string }): Promise<void>;
}

/** Push "something changed, go refetch" signals only — never raw order/dealer data (so a
 * broadcast topic can be unauthenticated-adjacent without ever leaking content; the receiving
 * client still has to call back through the normal capability-checked engine action to read the
 * real data). Best-effort: a failure here must never fail the action that triggered it. */
export interface RealtimePort {
  publish(channel: string, event: string, payload: Record<string, unknown>): Promise<void>;
}

/** Takes money for a dealer order. Razorpay in the Edge Functions, a fake in tests. */
export interface PaymentPort {
  /** False while the Razorpay keys are not set on the server. */
  configured(): boolean;
  /** The public key id the browser needs to open the payment window (never the secret). */
  keyId(): string;
  /** Creates the Razorpay order for exactly `amountPaise`. */
  createOrder(args: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<{ razorpayOrderId: string }>;
  /** Razorpay's signature over `order_id|payment_id`, checked with the secret key. */
  verifySignature(args: { razorpayOrderId: string; razorpayPaymentId: string; signature: string }): Promise<boolean>;
}

export interface EngineDeps {
  /** The websites where dealer-name addresses already open; none when unset. */
  connectedSites?: PortalSite[];
  repo: DealerRepo;
  odoo: OdooPort;
  auth: AuthPort;
  notifier?: NotifierPort;
  /** Online payment of dealer orders. Without it the "Make payment" button answers that payment is unavailable. */
  payments?: PaymentPort;
  realtime?: RealtimePort;
  photos?: PhotoPort;
  now?: () => Date;
  /** Injectable for deterministic tests. */
  random?: () => number;
}
