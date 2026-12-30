import type { WebsiteProduct } from "../../../../supabase/functions/_shared/dealer/types";
import type { PortalSite } from "../../../../supabase/functions/_shared/dealer/portalAddress";
import { callApi } from "../../../dealer/lib/transport";
import type { ProductOptions, ProductRequest, ProductVehicle } from "../../../dealer/lib/productRequests";
import type { SupportRequest, SupportStatus } from "../../../dealer/lib/support";
import type { Address, CatalogPage, OrderItem, OrderPayment, DeliveryInfo, OrderMilestone, OrderTimelineEvent } from "../../../dealer/lib/dealerApi";

export type { DeliveryInfo, OrderMilestone, OrderTimelineEvent };
export { MANUAL_TRACKING_MILESTONES, MILESTONE_LABELS } from "../../../dealer/lib/dealerApi";

// Response shapes of the `admin-dealers` function (supabase/functions/_shared/dealer/engine.ts).

export type DealerStatus = "draft" | "invited" | "active" | "suspended" | "archived";
export type TaxBasis = "exclusive" | "inclusive";

export interface PendingOrderSummary {
  id: string;
  orderNumber: string;
  status: "pending_sync" | "quotation" | "confirmed" | "completed" | "cancelled";
}

export interface DealerListRow {
  id: string;
  dealerCode: string;
  displayName: string;
  legalName: string;
  status: DealerStatus;
  logoPath: string | null;
  accentColor: string | null;
  ownerEmail: string;
  assignedCount: number;
  lastOrderAt: string | null;
  lastLoginAt: string | null;
  updatedAt: string;
  pendingOrder: PendingOrderSummary | null;
}

export type SortKey = "name" | "status" | "code" | "created" | "updated";

export interface DealerRecord {
  id: string;
  dealer_code: string;
  legal_name: string;
  display_name: string;
  contact_name: string | null;
  contact_email: string;
  contact_phone: string | null;
  gstin: string | null;
  billing_address: Address;
  shipping_address: Address;
  currency: "INR";
  status: DealerStatus;
  linked_odoo_partner_id: number | null;
  purchase_method: "request_order" | "po_required";
  shipping_policy: "as_agreed" | "free" | "flat";
  flat_shipping_paise: number;
  payment_terms: string | null;
  credit_limit_paise: number | null;
  portal_slug: string | null;
  portal_site?: PortalSite;
  support_name?: string | null;
  support_email?: string | null;
  support_phone?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Terms {
  purchaseMethod: "request_order" | "po_required";
  shippingPolicy: "as_agreed" | "free" | "flat";
  flatShippingPaise: number;
  paymentTerms: string | null;
  creditLimitPaise: number | null;
}

export interface BrandingRecord {
  dealer_id: string;
  logo_path: string | null;
  cover_path: string | null;
  accent_color: string;
  tagline: string | null;
  welcome_text: string | null;
  show_public_price: boolean;
  delite_mark?: "footer" | "header" | "none";
}

export interface ReadinessIssue {
  code: string;
  message: string;
  variantIds?: number[];
}

export interface DealerUserView {
  id: string;
  name?: string | null;
  /** Null for someone who signs in with a mobile number only. */
  email: string | null;
  phone?: string | null;
  role: "owner" | "buyer";
  status: "invited" | "active" | "disabled";
  invitedAt: string;
  lastLoginAt: string | null;
}

export interface OfferView {
  id: string;
  title: string;
  body: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
}

export interface DealerDetailData {
  dealer: DealerRecord;
  terms: Terms;
  branding: BrandingRecord | null;
  users: DealerUserView[];
  offers: OfferView[];
  stats: { assigned: number; draftPrices: number; activePrices: number; orders: Record<string, number> };
  readiness: ReadinessIssue[];
  ready: boolean;
}

export interface PriceView {
  id: string;
  minQty: number;
  pricePaise: number;
  taxBasis: TaxBasis;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  version: number;
  status: "draft" | "active" | "expired";
}

export type GridState = "ok" | "missing_price" | "draft_only" | "draft_pending" | "expiring";

export interface GridRow {
  variantId: number;
  templateId: number;
  sku: string | null;
  name: string;
  isVisible: boolean;
  isOrderable: boolean;
  minQty: number;
  qtyMultiple: number;
  featuredRank: number | null;
  activePrice: PriceView | null;
  draftPrice: PriceView | null;
  tiers: PriceView[];
  state: GridState;
  publicPricePaise: number | null;
  availableInOdoo: boolean | null;
}

export interface MasterProduct {
  templateId: number;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  variants: { variantId: number; sku: string | null; name: string; attributes: { attribute: string; value: string }[]; publicPricePaise: number; purchasable: boolean; assigned: boolean }[];
}

export interface ImportRow {
  line: number;
  sku: string;
  status: "ok" | "error";
  errors: string[];
  productName: string | null;
  variantId: number | null;
  assigned: boolean;
  currentPricePaise: number | null;
  newPricePaise: number | null;
  taxBasis: TaxBasis | null;
  tierQty: number;
  /** Optional: an older deployed function does not send it. */
  changes?: string[];
  /** Optional: an older deployed function does not send these two. */
  productSku?: string | null;
  publicPricePaise?: number | null;
  /** The minimum order quantity the row sets, or null when it leaves it alone. */
  minQty?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  /** The row was changed in the preview. */
  edited?: boolean;
  action: "create" | "update" | "unchanged" | "error";
}

/** A change to one row of the import preview, by its line. Text in the file's own format; "" clears. */
export interface ImportEdit {
  line: number;
  price: string;
  tax: TaxBasis;
  from: string;
  until: string;
  moq: string;
  /** Set by Edit selected: show or hide the product. Left out = as in the file. */
  visible?: "yes" | "no";
}

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: "pending_sync" | "quotation" | "confirmed" | "completed" | "cancelled";
  odooOrderName: string | null;
  totalPaise: number;
  subtotalPaise: number;
  taxPaise: number;
  poReference: string | null;
  createdAt: string;
  dealerId: string;
  dealerName: string;
  dealerCode: string | null;
  lastSyncError: string | null;
  retryCount: number;
  syncPending: boolean;
  shippingAddress: Address;
  notes: string | null;
  rejectionReason: string | null;
  paymentReceivedAt?: string | null;
  /** Null until paid: how much, how (Razorpay or marked by hand) and the Razorpay payment id. */
  payment?: OrderPayment | null;
  paymentLocked?: boolean;
  tracking: { carrier: string | null; ref: string | null; url: string | null; milestone: OrderMilestone | null; eta: string | null; note: string | null; updatedAt: string | null } | null;
}

/** One online payment attempt on a dealer order (admin only). paid_duplicate: money received for an order that was already paid. */
export interface OnlinePaymentAttempt {
  id: string;
  status: "created" | "paid" | "failed" | "paid_duplicate";
  amountPaise: number;
  /** upi, card, netbanking, ... as Razorpay reports it. */
  method: string | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  failureReason: string | null;
  paidVia: "browser" | "webhook" | null;
  createdAt: string;
  paidAt: string | null;
}

export type AdminProductRequest = ProductRequest & { dealerId: string; dealerName: string; sellingPricePaise: number | null; odooTemplateId: number | null; lastError: string | null };
export type AdminSupportRequest = SupportRequest & { dealerId: string; dealerName: string };

export interface AuditEntry {
  id: number;
  at: string;
  actorType: string;
  actorId: string | null;
  actorName?: string;
  event: string;
  entity: string | null;
  entityId: string | null;
  oldValue: unknown;
  newValue: unknown;
}

/** One line of the product history. `product` is how it is now; null when the dealer deleted it. */
export type ProductHistoryEntry = AuditEntry & { dealerId: string | null; dealerName: string; product: AdminProductRequest | null };
/** A deleted line of the history. `goneAt`: when it leaves the recycle bin for good. */
export type ProductBinEntry = ProductHistoryEntry & { deletedAt: string; deletedBy: string | null; goneAt: string };
export type WebsiteProductRow = WebsiteProduct & { slug: string; dealerName: string | null; removalReason: string | null };

/** Names for the ids an activity page mentions. */
export interface ActivityLookups {
  people: Record<string, string>;
  products: Record<string, string>;
  orders: Record<string, string>;
  dealers: Record<string, string>;
  /** Variant id -> product id, for pictures. */
  templates?: Record<string, number>;
  /** What each order placed on this page contained, by order id. */
  orderItems?: Record<string, { variantId: number; templateId: number; name: string; quantity: number }[]>;
  /** This dealer's logins by account id. */
  accounts?: Record<string, { userId: string; login: string | null; named: boolean }>;
}

export interface ReconcileReport {
  checkedAt: string;
  checked: number;
  odooReachable: boolean;
  issues: { orderId: string; orderNumber: string; dealerName: string; kind: string; detail: string }[];
}

export interface ManagerView {
  userId: string;
  name: string | null;
  dealerIds: string[] | null;
  hasGrant: boolean;
  canManagePricing: boolean;
}

const a = <T>(action: string, payload: Record<string, unknown> = {}) => callApi<T>("admin-dealers", action, payload);

export const adminDealers = {
  list: (p: { search?: string; status?: string; page?: number; pageSize?: number; sortBy?: SortKey; sortDir?: "asc" | "desc"; awaitingOrder?: boolean }) => a<{ rows: DealerListRow[]; total: number; page: number; pageSize: number }>("dealers.list", p),
  get: (id: string) => a<DealerDetailData>("dealers.get", { id }),
  create: (p: Record<string, unknown>) => a<{ dealer: DealerRecord }>("dealers.create", p),
  update: (p: Record<string, unknown>) => a<{ dealer: DealerRecord; terms: Terms }>("dealers.update", p),
  branding: (p: Record<string, unknown>) => a<{ branding: BrandingRecord }>("dealers.branding", p),
  deliteMarkAll: (deliteMark: "footer" | "header" | "none") => a<{ updated: number }>("dealers.deliteMarkAll", { deliteMark }),
  setStatus: (id: string, status: DealerStatus) => a<{ dealer: DealerRecord }>("dealers.setStatus", { id, status }),
  bulkSuspend: (ids: string[]) => a<{ suspended: number; skipped: string[] }>("dealers.bulkSuspend", { ids, confirm: true }),
  /** Email (default): emails the owner a link. "whatsapp": creates the owner's login without emailing, and returns the user to send the link to. */
  invite: (id: string, channel: "email" | "whatsapp" = "email") => a<{ dealer: DealerRecord; existingAccount: boolean; userId?: string }>("dealers.invite", channel === "whatsapp" ? { id, channel } : { id }),
  setUserName: (id: string, userId: string, name: string) => a<{ name: string }>("dealers.setUserName", { id, userId, name }),
  addUser: (id: string, who: { name: string; email: string; phone: string }) => a<{ user: { id: string } }>("dealers.addUser", { id, ...who }),
  editUser: (id: string, userId: string, who: { email: string; phone: string }) => a<{ user: { id: string; email: string | null; phone: string | null; status: string }; sessionsRevoked: boolean }>("dealers.editUser", { id, userId, ...who }),
  setUserStatus: (id: string, userId: string, status: "active" | "disabled") => a<{ user: { id: string; status: string } }>("dealers.setUserStatus", { id, userId, status }),
  sendReset: (id: string, userId: string) => a<{ sent: boolean }>("dealers.sendReset", { id, userId }),
  whatsappAccessLink: (id: string, userId: string, purpose: "invite" | "reset") => a<{ sent: boolean; phone: string; purpose: "invite" | "reset"; message?: string }>("dealers.whatsappDraft", { id, userId, purpose }),
  revokeSessions: (id: string) => a<{ revoked: number }>("dealers.revokeSessions", { id }),
  saveOffer: (p: { dealerId: string; title: string; body?: string; startsAt?: string; endsAt?: string }) => a<{ offer: OfferView }>("offers.save", p),
  deleteOffer: (dealerId: string, offerId: string) => a<{ ok: boolean }>("offers.delete", { dealerId, offerId }),

  searchMaster: (p: { dealerId: string; q?: string; page?: number; unassignedOnly?: boolean }) => a<{ items: MasterProduct[]; total: number; totalPages: number; page: number }>("catalog.searchMaster", p),
  catalog: (p: { dealerId: string; filter?: string; q?: string; page?: number; pageSize?: number; live?: boolean }) => a<{ rows: GridRow[]; total: number; totalPages: number; page: number }>("catalog.get", p),
  assign: (dealerId: string, variantIds: number[]) => a<{ assigned: number }>("catalog.assign", { dealerId, variantIds }),
  unassign: (dealerId: string, variantIds: number[]) => a<{ removed: number }>("catalog.unassign", { dealerId, variantIds }),
  updateAccess: (p: Record<string, unknown>) => a<{ ok: boolean }>("catalog.updateAccess", p),
  /** The same MOQ and/or visibility for many products at once (live immediately). */
  updateAccessMany: (dealerId: string, variantIds: number[], patch: { minQty?: number; isVisible?: boolean }) => a<{ updated: number; unchanged: number; notAssigned: number }>("catalog.updateAccessMany", { dealerId, variantIds, ...patch }),

  saveDraft: (p: { dealerId: string; variantId: number; pricePaise: number; taxBasis: TaxBasis; startsAt?: string | null; endsAt?: string | null; note?: string | null; minQuantity?: number }) => a<unknown>("prices.saveDraft", p),
  saveDrafts: (dealerId: string, items: { variantId: number; pricePaise: number; taxBasis: TaxBasis; startsAt: string | null; endsAt: string | null }[]) => a<{ drafted: number }>("prices.saveDrafts", { dealerId, items }),
  discardDraft: (dealerId: string, variantIds: number[]) => a<{ discarded: number }>("prices.discardDraft", { dealerId, variantIds }),
  removeTier: (dealerId: string, ruleId: string) => a<{ ok: boolean }>("prices.removeTier", { dealerId, ruleId }),
  applyToVariants: (dealerId: string, variantId: number, minQuantity?: number) => a<{ drafted: number }>("prices.applyToVariants", { dealerId, variantId, minQuantity }),
  publish: (dealerId: string, variantIds?: number[]) => a<{ published: number; expired: number }>("prices.publish", { dealerId, variantIds }),
  history: (dealerId: string, variantId?: number) => a<{ rules: { id: string; variantId: number; minQty: number; status: string; pricePaise: number; taxBasis: TaxBasis; startsAt: string | null; endsAt: string | null; note: string | null; version: number; createdAt: string }[] }>("prices.history", { dealerId, variantId }),
  revert: (dealerId: string, ruleId: string) => a<{ published: number }>("prices.revert", { dealerId, ruleId }),
  bulkAdjust: (dealerId: string, variantIds: number[], percent: number) => a<{ drafted: number; skipped: number[] }>("prices.bulkAdjust", { dealerId, variantIds, percent, confirm: true }),
  copyFrom: (dealerId: string, fromDealerId: string, withPrices: boolean) => a<{ assigned: number; drafted: number }>("prices.copyFrom", { dealerId, fromDealerId, withPrices }),
  importPreview: (dealerId: string, csv: string, edits: ImportEdit[] = []) => a<{ fatal: string | null; rows: ImportRow[]; summary: { total: number; ok: number; errors: number } }>("prices.importPreview", { dealerId, csv, edits }),
  importCommit: (dealerId: string, csv: string, skipInvalid: boolean, edits: ImportEdit[] = []) => a<{ drafted: number; assigned: number; skipped: number; updated?: number }>("prices.importCommit", { dealerId, csv, skipInvalid, edits }),
  previewCatalog: (dealerId: string, p: { q?: string; page?: number; pageSize?: number } = {}) => a<{ preview: true; dealer: { displayName: string }; branding: BrandingRecord | null; catalog: CatalogPage }>("preview.catalog", { dealerId, ...p }),

  orders: (p: { dealerId?: string; status?: string; page?: number; pageSize?: number }) => a<{ rows: AdminOrderRow[]; total: number; page: number; pageSize: number }>("orders.list", p),
  order: (id: string, live = true) => a<{ order: AdminOrderRow; items: OrderItem[]; deliveries: DeliveryInfo[]; milestone: OrderMilestone; timeline: OrderTimelineEvent[]; onlinePayments?: OnlinePaymentAttempt[] }>("orders.get", live ? { id } : { id, live }),
  retrySync: (id: string) => a<{ synced: boolean }>("orders.retrySync", { id }),
  acceptOrder: (id: string) => a<{ order: AdminOrderRow }>("orders.accept", { id }),
  rejectOrder: (id: string, reason: string) => a<{ order: AdminOrderRow }>("orders.reject", { id, reason }),
  setPayment: (id: string, received: boolean) => a<{ order: AdminOrderRow }>("orders.setPayment", { id, received }),
  updateTracking: (id: string, p: { carrier?: string; trackingRef?: string; trackingUrl?: string; milestone?: string; eta?: string; note?: string }) =>
    a<{ order: AdminOrderRow; milestone: OrderMilestone }>("orders.trackingUpdate", { id, ...p }),
  reconcile: () => a<ReconcileReport>("orders.reconcile"),
  /** Which websites already open dealer-name addresses. */
  portalSites: () => a<{ connected: PortalSite[] }>("dealers.portalSites"),
  pendingCount: () => a<{ count: number }>("orders.pendingCount"),
  supportRequests: (p: { status?: string; page?: number; pageSize?: number }) => a<{ rows: AdminSupportRequest[]; total: number; page: number; pageSize: number }>("support.list", p),
  updateSupportRequest: (id: string, p: { status: SupportStatus; reply: string | null }) => a<{ request: SupportRequest }>("support.update", { id, ...p }),
  openSupportCount: () => a<{ count: number }>("support.openCount"),
  productOptions: () => a<ProductOptions>("products.options"),
  productRequests: (p: { dealerId?: string; status?: string; askedRemoval?: boolean; page?: number; pageSize?: number }) => a<{ rows: AdminProductRequest[]; total: number; page: number; pageSize: number }>("products.list", p),
  openProductCount: (dealerId?: string) => a<{ count: number; removals: number }>("products.openCount", { dealerId }),
  productHistory: (p: { show?: string; perProduct?: boolean; dealerId?: string; requestId?: string; search?: string; from?: string; to?: string; page?: number; pageSize?: number }) => a<{ rows: ProductHistoryEntry[]; total: number; page: number; pageSize: number }>("products.history", p),
  deleteProductHistory: (id: string) => a<unknown>("products.historyDelete", { id }),
  restoreProductHistory: (id: string) => a<unknown>("products.historyRestore", { id }),
  productBin: (p: { page?: number; pageSize?: number }) => a<{ rows: ProductBinEntry[]; total: number; page: number; pageSize: number; days: number }>("products.bin", p),
  setProductBinDays: (days: number) => a<{ days: number }>("products.binDays", { days }),
  websiteProducts: (p: { state?: string; search?: string; page?: number }) => a<{ rows: WebsiteProductRow[]; total: number; page: number; pageSize: number }>("website.products", p),
  /** Every product, archived ones too. Null when there are too many to hold in the browser. */
  allWebsiteProducts: () => a<{ rows: WebsiteProductRow[] | null }>("website.allProducts"),
  websiteProduct: (templateId: number) => a<{ product: WebsiteProductRow | null }>("website.product", { templateId }),
  /** Null = Odoo could not say. */
  websiteProductOpenOrders: (templateId: number) => a<{ count: number | null }>("website.openOrders", { templateId }),
  setWebsiteProductVisible: (templateId: number, visible: boolean) => a<{ state: "live" | "hidden" }>("website.setVisible", { templateId, visible }),
  archiveWebsiteProduct: (templateId: number, note: string | null) => a<{ state: "archived" }>("website.archive", { templateId, note }),
  unarchiveWebsiteProduct: (templateId: number) => a<{ state: "live" | "hidden" }>("website.unarchive", { templateId }),
  /** Null = Odoo could not say. */
  productOpenOrders: (id: string) => a<{ count: number | null }>("products.openOrders", { id }),
  archiveProduct: (id: string, note: string | null) => a<{ request: ProductRequest }>("products.archive", { id, note }),
  keepProduct: (id: string, note: string) => a<{ request: ProductRequest }>("products.keep", { id, note }),
  requestProductChanges: (id: string, note: string) => a<{ request: ProductRequest }>("products.requestChanges", { id, note }),
  rejectProduct: (id: string, note: string) => a<{ request: ProductRequest }>("products.reject", { id, note }),
  approveProduct: (p: { id: string; updatedAt: string; name: string; description: string; vehicle: ProductVehicle; brandId: number | null; typeId: number | null; sellingPricePaise: number; publish: boolean }) => a<{ request: ProductRequest; photosFailed: number }>("products.approve", p),
  audit: (dealerId: string, p: { page?: number; pageSize?: number; category?: string; search?: string; from?: string; to?: string } = {}) =>
    a<{ rows: AuditEntry[]; total: number; page: number; pageSize: number; lookups?: ActivityLookups }>("audit.list", { dealerId, page: p.page ?? 1, pageSize: p.pageSize, category: p.category, search: p.search, from: p.from, to: p.to }),

  securitySummary: () => a<{ sinceHours: number; denied: number; crossTenant: number; alert: boolean }>("security.summary"),
  managers: () => a<{ managers: ManagerView[] }>("roles.listManagers"),
  setGrant: (userId: string, dealerIds: string[] | null, canManagePricing: boolean) => a<unknown>("roles.setGrant", { userId, dealerIds, canManagePricing }),
};
