import { callApi, uploadApi } from "./transport";
import type { ProductOptions, ProductRequest, ProductRequestInput } from "./productRequests";
import type { SupportCategory, SupportPriority, SupportRequest } from "./support";

// Response shapes of the `dealer-portal` function (see supabase/functions/_shared/dealer/engine.ts).
// Prices are integer paise everywhere; the UI only ever formats them.

export interface Address {
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export type UnavailableReason = "unavailable" | "out_of_stock" | "not_orderable" | "no_price";

export interface CatalogVariant {
  variantId: number;
  sku: string | null;
  name: string;
  attributes: { attribute: string; value: string }[];
  pricePaise: number | null;
  taxBasis: "exclusive" | "inclusive" | null;
  /** Volume pricing in force: price applies from this quantity up (first tier = base price). */
  tiers: { minQty: number; pricePaise: number }[];
  orderable: boolean;
  unavailableReason: UnavailableReason | null;
  minQty: number;
  qtyMultiple: number;
  publicPricePaise: number | null;
}

export interface ProductMediaItem {
  id: string;
  url: string;
  alt: string;
}

export interface CatalogProduct {
  templateId: number;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  /** Full gallery (primary + Odoo product.image rows) — only populated on the single-product
   * detail read (catalog.get); list/search reads leave this empty and the catalogue grid keeps
   * using `imageUrl`. */
  media: ProductMediaItem[];
  categories: string[];
  description: string | null;
  fromPricePaise: number | null;
  variants: CatalogVariant[];
}

/** One product of the list the search bar searches in the browser. */
export interface SearchIndexProduct {
  templateId: number;
  name: string;
  skus: string[];
  imageUrl: string | null;
  category: string | null;
  fromPricePaise: number | null;
  taxBasis: "exclusive" | "inclusive" | null;
  variantCount: number;
}

export interface CatalogPage {
  items: CatalogProduct[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** What an order says about its payment. `razorpay`: the dealer paid online. `manual`: Delite marked it received. */
export interface OrderPayment {
  method: "razorpay" | "manual";
  amountPaise: number;
  /** The Razorpay payment id of an online payment. */
  reference: string | null;
  receivedAt: string;
}

/** What the payment window needs. The amount is the order's own total, set by the server. */
export interface PayStart {
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  orderNumber: string;
  description: string;
  prefill: { name: string | null; email: string | null; contact: string | null };
}

export interface OrderSummary {
  id: string;
  orderNumber: string;
  status: "pending_sync" | "quotation" | "confirmed" | "completed" | "cancelled";
  odooOrderName: string | null;
  subtotalPaise: number;
  taxPaise: number;
  shippingPaise: number;
  totalPaise: number;
  shippingAddress: Address;
  poReference: string | null;
  notes: string | null;
  rejectionReason: string | null;
  /** Manual, admin-entered tracking overlay (see OrderMilestone) — null until an admin sets it. */
  paymentReceivedAt?: string | null;
  /** Null until paid. */
  payment?: OrderPayment | null;
  /** Confirmed but not paid: the later stages wait. */
  paymentLocked?: boolean;
  tracking: { carrier: string | null; ref: string | null; url: string | null; milestone: OrderMilestone | null; eta: string | null; note: string | null; updatedAt: string | null } | null;
  createdAt: string;
  updatedAt: string;
  syncPending: boolean;
}

/** Mirrors supabase/functions/_shared/dealer/types.ts ORDER_MILESTONES. */
export type OrderMilestone = "placed" | "awaiting_confirmation" | "confirmed" | "processing" | "packed" | "shipped" | "delivered";

export interface OrderItem {
  variantId: number;
  templateId: number;
  sku: string | null;
  name: string;
  quantity: number;
  unitPricePaise: number;
  taxBasis: "exclusive" | "inclusive";
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  imageUrl: string | null;
  media: { id: string; url: string; alt: string }[];
}

export type LineIssue = "out_of_stock" | "not_assigned" | "hidden" | "not_orderable" | "no_price" | "unavailable" | "below_min" | "bad_multiple" | "tax_unsupported";

export interface QuoteLine {
  variantId: number;
  templateId: number | null;
  sku: string | null;
  name: string;
  quantity: number;
  unitPricePaise: number | null;
  taxBasis: "exclusive" | "inclusive" | null;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  minQty: number;
  qtyMultiple: number;
  previousPricePaise: number | null;
  priceChanged: boolean;
  tierMinQty: number;
  issues: LineIssue[];
  imageUrl: string | null;
  attributes: { attribute: string; value: string }[];
}

export interface CreditInfo {
  limitPaise: number;
  usedPaise: number;
  availablePaise: number;
}

export interface Quote {
  fingerprint: string;
  expiresAt: string;
  lines: QuoteLine[];
  subtotalPaise: number;
  taxPaise: number;
  shippingPaise: number;
  shippingLabel: string;
  totalPaise: number;
  canOrder: boolean;
  needsAcknowledgement: boolean;
  purchaseMethod: "request_order" | "po_required";
  paymentTerms: string | null;
  credit: (CreditInfo & { wouldExceed: boolean }) | null;
}

export interface Me {
  dealer: { id: string; code: string; displayName: string; legalName: string; status: string };
  /** `name` is null until one is saved; an older deployed function does not send it. */
  user: { email: string; name?: string | null; orderSoundsEnabled?: boolean };
  branding: { logoPath: string | null; coverPath: string | null; accentColor: string; tagline: string | null; welcomeText: string | null; deliteMark?: "footer" | "header" | "none" } | null;
  terms: { purchaseMethod: "request_order" | "po_required"; paymentTerms: string | null; shippingLabel: string };
  /** Optional: an older deployed function does not send it. */
  support?: { name: string | null; email: string | null; phone: string | null };
  credit: CreditInfo | null;
  offers: { id: string; title: string; body: string | null; endsAt: string | null }[];
  stats: { assignedProducts: number; orderableProducts: number; totalOrders: number; openOrders: number; cartLines: number };
  recentOrders: OrderSummary[];
  featured: CatalogProduct[];
}

/** Fast path for the shell's first paint — DB reads only, no Odoo call. See `Me` for the full shape. */
export type MeEssential = Pick<Me, "dealer" | "user" | "branding" | "terms" | "support"> & { cartLines: number };

/** Slower, non-essential dashboard data loaded in the background after `MeEssential`. */
export type MeExtra = Pick<Me, "credit" | "offers" | "recentOrders" | "featured"> & { stats: Omit<Me["stats"], "cartLines"> };

export interface AccountInfo {
  legalName: string;
  displayName: string;
  code: string;
  contactName: string | null;
  contactEmail: string;
  contactPhone: string | null;
  shippingAddress: Address;
  paymentTerms: string | null;
  purchaseMethod: "request_order" | "po_required";
}

export interface Insights {
  days: number;
  orders: number;
  spendPaise: number;
  averageOrderPaise: number;
  monthly: { month: string; spendPaise: number }[];
  topProducts: { name: string; qty: number; spendPaise: number }[];
}

export interface TeamUser {
  id: string;
  name?: string | null;
  email: string | null;
  phone?: string | null;
  status: "invited" | "active" | "disabled";
  lastLoginAt: string | null;
  isYou: boolean;
}

export interface DeliveryInfo {
  state: string;
  doneAt: string | null;
  trackingRef: string | null;
  trackingUrl: string | null;
}

export const ORDER_MILESTONES: OrderMilestone[] = ["placed", "awaiting_confirmation", "confirmed", "processing", "packed", "shipped", "delivered"];
export const MANUAL_TRACKING_MILESTONES: OrderMilestone[] = ["processing", "packed", "shipped", "delivered"];
export const MILESTONE_LABELS: Record<OrderMilestone, string> = {
  placed: "Order placed",
  awaiting_confirmation: "Awaiting confirmation",
  confirmed: "Confirmed",
  processing: "Processing",
  packed: "Packed / ready",
  shipped: "Shipped",
  delivered: "Delivered",
};

export interface OrderTimelineEvent {
  at: string;
  event: string;
  by: string;
  /** Person's name; sent to admins only. */
  byName?: string;
  newValue: unknown;
}

export interface NotificationItem {
  id: number;
  at: string;
  event: string;
  orderId: string | null;
  orderNumber: string | null;
  unread: boolean;
}

type CartListener = (quote: Quote | null) => void;
const cartListeners = new Set<CartListener>();
/** Hears every cart answer from the server, so the cart drawer, header badge and cart pages never disagree. `null`: an order emptied it. */
export function onCartQuote(listener: CartListener): () => void {
  cartListeners.add(listener);
  return () => {
    cartListeners.delete(listener);
  };
}
function cartCall(action: string, payload?: Record<string, unknown>) {
  return callApi<{ quote: Quote }>("dealer-portal", action, payload).then((res) => {
    cartListeners.forEach((listener) => listener(res.quote));
    return res;
  });
}

export const dealerApi = {
  productOptions: () => callApi<ProductOptions>("dealer-portal", "products.options"),
  productRequests: () => callApi<{ requests: ProductRequest[] }>("dealer-portal", "products.list"),
  uploadProductPhoto: (data: string, opts: { signal: AbortSignal; onProgress: (percent: number) => void }) => uploadApi<{ path: string }>("products.uploadPhoto", { data }, opts),
  saveProductRequest: (p: ProductRequestInput) => callApi<{ request: ProductRequest }>("dealer-portal", "products.save", { ...p }),
  /** Only before approval. */
  deleteProductRequest: (id: string) => callApi<{ ok: true }>("dealer-portal", "products.delete", { id }),
  askProductRemoval: (id: string, reason: string) => callApi<{ ok: true }>("dealer-portal", "products.askRemoval", { id, reason }),
  cancelProductRemoval: (id: string) => callApi<{ ok: true }>("dealer-portal", "products.cancelRemoval", { id }),
  supportRequests: () => callApi<{ requests: SupportRequest[] }>("dealer-portal", "support.list"),
  createSupportRequest: (p: { category: SupportCategory; priority: SupportPriority; subject: string; description: string; orderNumber?: string }) => callApi<{ request: SupportRequest }>("dealer-portal", "support.create", p),
  me: () => callApi<Me>("dealer-portal", "me"),
  meEssential: () => callApi<MeEssential>("dealer-portal", "me.essential"),
  /** "numbers" comes from the database, "featured" from Odoo: asked apart so the numbers never wait. */
  meExtra: (part: "numbers" | "featured") => callApi<Partial<MeExtra>>("dealer-portal", "me.extra", { part }),
  catalog: (p: { q?: string; page?: number; pageSize?: number; categoryId?: number; companyId?: number }) => callApi<CatalogPage>("dealer-portal", "catalog.list", p),
  searchIndex: () => callApi<{ items: SearchIndexProduct[] }>("dealer-portal", "catalog.index"),
  categories: (companyId?: number) => callApi<{ categories: { id: number; name: string; count: number; company?: boolean }[] }>("dealer-portal", "catalog.categories", companyId ? { companyId } : {}),
  product: (templateId: number) => callApi<{ product: CatalogProduct; related: CatalogProduct[] }>("dealer-portal", "catalog.get", { templateId }),
  cart: () => cartCall("cart.get"),
  setItem: (variantId: number, quantity: number) => cartCall("cart.setItem", { variantId, quantity }),
  acknowledge: () => cartCall("cart.acknowledge"),
  removeInvalid: () => cartCall("cart.removeInvalid"),
  clearCart: () => cartCall("cart.clear"),
  placeOrder: (p: { idempotencyKey: string; acceptedFingerprint: string; shippingAddress: Address; poReference?: string; notes?: string }) =>
    callApi<{ order: OrderSummary; items: OrderItem[]; replayed: boolean; odooSynced: boolean }>("dealer-portal", "orders.place", p).then((res) => {
      cartListeners.forEach((listener) => listener(null));
      return res;
    }),
  orders: (p: { page?: number; pageSize?: number; status?: string }) => callApi<{ rows: OrderSummary[]; total: number; page: number; totalPages: number }>("dealer-portal", "orders.list", p),
  /** `live: false` skips Odoo, for a quick first look (see useOrderDetail). */
  order: (id: string, live = true) =>
    callApi<{
      order: OrderSummary;
      items: OrderItem[];
      deliveries: DeliveryInfo[];
      milestone: OrderMilestone;
      timeline: OrderTimelineEvent[];
    }>("dealer-portal", "orders.get", live ? { id } : { id, live }),
  reorder: (id: string) => callApi<{ added: string[]; skipped: { name: string; reason: string }[] }>("dealer-portal", "orders.reorder", { id }),
  /** Opens a Razorpay payment for a confirmed order that is waiting for payment. */
  payStart: (id: string) => callApi<PayStart>("dealer-portal", "orders.payStart", { id }),
  /** Reports a finished payment; the server checks Razorpay's signature before it unlocks anything. */
  payConfirm: (id: string, p: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) => callApi<{ paid: true; duplicate: boolean; order: OrderSummary }>("dealer-portal", "orders.payConfirm", { id, ...p }),
  insights: (days = 90) => callApi<Insights>("dealer-portal", "insights", { days }),
  team: () => callApi<{ users: TeamUser[] }>("dealer-portal", "team.list"),
  account: () => callApi<{ dealer: AccountInfo }>("dealer-portal", "account.get"),
  setMyName: (name: string) => callApi<{ name: string }>("dealer-portal", "account.setName", { name }),
  updateAccount: (p: { contactName?: string | null; contactPhone?: string | null; shippingAddress?: Address }) => callApi<{ dealer: AccountInfo }>("dealer-portal", "account.update", p),
  updateOrderSounds: (enabled: boolean) => callApi<{ orderSoundsEnabled: boolean }>("dealer-portal", "account.updateOrderSounds", { enabled }),
  notifications: () => callApi<{ seenBefore: string | null; items: NotificationItem[] }>("dealer-portal", "notifications.list"),
  markNotificationsSeen: () => callApi<{ ok: boolean }>("dealer-portal", "notifications.markSeen"),
};
