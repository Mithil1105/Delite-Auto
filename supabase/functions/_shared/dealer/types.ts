// supabase/functions/_shared/dealer/types.ts
//
// Pure domain types for the dealer (B2B) portal — no Deno/Node/browser APIs, so the exact same
// engine runs in the Edge Functions, in Vitest, and in the in-browser demo backend.
// See Documentations MD/dealer-portal.md.

import type { PortalSite } from "./portalAddress.ts";
export type DealerStatus = "draft" | "invited" | "active" | "suspended" | "archived";
export type DealerUserStatus = "invited" | "active" | "disabled";
export type TaxBasis = "exclusive" | "inclusive";
export type PriceStatus = "draft" | "active" | "expired";
export type OrderStatus = "pending_sync" | "quotation" | "confirmed" | "completed" | "cancelled";

export interface Address {
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface DealerRow {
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
  /** Own address: `<site>/dealer/<portal_slug>`; null = only the shared dealer portal address. */
  portal_slug: string | null;
  /** The website that address is on. Unset = Delite. */
  portal_site?: PortalSite;
  /** The Delite person this dealer contacts; unset = the general Delite contact. */
  support_name?: string | null;
  support_email?: string | null;
  support_phone?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DealerUserRow {
  id: string;
  dealer_id: string;
  auth_user_id: string;
  email: string;
  /** E.164, optional. See mobile.ts. */
  phone?: string | null;
  /** The person's own name, optional. */
  full_name?: string | null;
  role: "owner" | "buyer";
  status: DealerUserStatus;
  invited_at: string;
  last_login_at: string | null;
  sessions_revoked_before: string | null;
  /** Lifecycle notifications (order accepted/rejected/fulfillment) with `created_at` at or before this
   * are "seen" — drives the dealer notification bell's unread count. Null = nothing seen yet. */
  notifications_seen_before: string | null;
  /** Dealer user's preference for spoken/chime order lifecycle alerts. */
  order_sounds_enabled?: boolean;
}

export interface BrandingRow {
  dealer_id: string;
  logo_path: string | null;
  cover_path: string | null;
  accent_color: string;
  tagline: string | null;
  welcome_text: string | null;
  show_public_price: boolean;
  /** Where the Delite Auto logo shows in the dealer portal. */
  delite_mark: "footer" | "header" | "none";
  updated_at: string;
}

export interface AccessRow {
  id: string;
  dealer_id: string;
  odoo_template_id: number;
  odoo_variant_id: number;
  sku: string | null;
  product_name: string;
  is_visible: boolean;
  is_orderable: boolean;
  minimum_quantity: number;
  quantity_multiple: number;
  featured_rank: number | null;
  updated_by: string | null;
  updated_at: string;
}

export interface PriceRuleRow {
  id: string;
  dealer_id: string;
  odoo_variant_id: number;
  /** Volume tier: this price applies from this quantity up (1 = the base price). */
  min_quantity: number;
  unit_price_paise: number;
  currency: "INR";
  tax_basis: TaxBasis;
  starts_at: string | null;
  ends_at: string | null;
  status: PriceStatus;
  deal_note: string | null;
  version: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CartItemRow {
  id: string;
  dealer_id: string;
  odoo_variant_id: number;
  quantity: number;
  quoted_price_paise: number | null;
  updated_at: string;
}

export interface OrderRow {
  id: string;
  dealer_id: string;
  order_number: string;
  idempotency_key: string;
  status: OrderStatus;
  odoo_sale_order_id: number | null;
  odoo_order_name: string | null;
  currency: "INR";
  subtotal_paise: number;
  tax_paise: number;
  shipping_paise: number;
  total_paise: number;
  shipping_address: Address;
  po_reference: string | null;
  notes: string | null;
  quote_fingerprint: string | null;
  placed_by: string | null;
  retry_count: number;
  last_sync_error: string | null;
  /** Set only when an admin rejects this order (status -> cancelled via orders.reject). */
  rejection_reason: string | null;
  /** Manual fulfillment tracking an admin enters directly (carrier doesn't always reach Odoo, or
   * the admin wants to supplement/override what Odoo's stock.picking reports). Null fields fall
   * back to the Odoo-derived delivery facts. Set only via orders.trackingUpdate. */
  tracking_carrier: string | null;
  tracking_ref: string | null;
  tracking_url: string | null;
  /** One of ORDER_MILESTONES, restricted to the post-confirmation stages an admin may assert by
   * hand (never "placed"/"awaiting_confirmation" — those follow order.status automatically). */
  tracking_milestone: OrderMilestone | null;
  tracking_eta: string | null;
  tracking_note: string | null;
  tracking_updated_at: string | null;
  tracking_updated_by: string | null;
  /** Set when the payment is received: by an admin through orders.setPayment, or by the dealer paying online
   * (then payment_received_by stays null and payment_method is "razorpay"). Null = not paid yet. */
  payment_received_at: string | null;
  payment_received_by: string | null;
  /** How it was paid. Null on orders marked paid before online payment existed (shown as "manual"). */
  payment_method: PaymentMethod | null;
  /** What was received, in paise. Null on those same older orders (shown as the order total). */
  payment_amount_paise: number | null;
  /** Razorpay payment id of an online payment. */
  payment_reference: string | null;
  created_at: string;
  updated_at: string;
}

export type PaymentMethod = "razorpay" | "manual";

/** One online payment attempt for a dealer order (table dealer_order_payments).
 * paid_duplicate: the money arrived but the order was already paid, so Delite has to refund it in Razorpay. */
export type OnlinePaymentStatus = "created" | "paid" | "failed" | "paid_duplicate";
export interface OnlinePaymentRow {
  id: string;
  dealer_id: string;
  dealer_order_id: string;
  amount_paise: number;
  currency: "INR";
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  status: OnlinePaymentStatus;
  /** upi, card, netbanking, ... as Razorpay reports it. */
  method: string | null;
  failure_reason: string | null;
  started_by: string | null;
  paid_via: "browser" | "webhook" | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

/** The dealer-visible fulfillment ladder (spec: "Order placed → Awaiting confirmation → Confirmed →
 * Processing → Packed/Ready → Shipped → Delivered"). "delivered" is reachable only by an admin's
 * manual tracking entry or a carrier-confirmed signal — Odoo's own stock.picking "done" state means
 * goods left the warehouse (shipped), never customer-confirmed delivery, so the system itself never
 * advances past "shipped" on its own. See Documentations MD/dealer-order-tracking.md. */
export const ORDER_MILESTONES = ["placed", "awaiting_confirmation", "confirmed", "processing", "packed", "shipped", "delivered"] as const;
export type OrderMilestone = typeof ORDER_MILESTONES[number];
/** Milestones an admin may set by hand via orders.trackingUpdate — only the post-confirmation ones. */
export const MANUAL_TRACKING_MILESTONES = ["processing", "packed", "shipped", "delivered"] as const satisfies readonly OrderMilestone[];

export interface OrderItemRow {
  id: string;
  order_id: string;
  odoo_template_id: number;
  odoo_variant_id: number;
  sku: string | null;
  product_name: string;
  quantity: number;
  unit_price_paise: number;
  tax_basis: TaxBasis;
  subtotal_paise: number;
  tax_paise: number;
  line_total_paise: number;
  price_rule_id: string | null;
  price_rule_version: number | null;
}

export interface AuditRow {
  id: number;
  dealer_id: string | null;
  actor_type: "admin" | "dealer" | "system";
  actor_id: string | null;
  event_type: string;
  entity: string | null;
  entity_id: string | null;
  old_value: unknown;
  new_value: unknown;
  request_id: string | null;
  created_at: string;
}

export interface TaxRecordLite {
  id: number;
  amount: number;
  amount_type: "percent" | "fixed" | "division" | "group" | "code";
  price_include?: boolean;
}

/** Live Odoo facts about one sellable variant — the authoritative side of every quote. */
export interface OdooVariantInfo {
  variantId: number;
  templateId: number;
  name: string;
  sku: string | null;
  /** Public reference price (list_price) in paise — never shown to a dealer unless opted in. */
  publicPricePaise: number;
  /** Variant AND template active/sale_ok/published in Odoo (master archival overrides assignment). */
  purchasable: boolean;
  taxes: TaxRecordLite[];
  attributes: { attribute: string; value: string }[];
  /** Only meaningful when the store tracks inventory (see odooPort); undefined = not tracked. */
  inStock?: boolean;
  inventoryTracked?: boolean;
}

/** One gallery entry — mirrors `_shared/odoo/catalog.ts`'s `CatalogMediaItem` (the public
 * storefront's shape), trimmed to what the dealer portal needs (no video). */
export interface OdooProductMediaItem {
  id: string;
  url: string;
  alt: string;
}

export interface OdooProductSummary {
  templateId: number;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  categories: string[];
  description?: string;
  /** Full gallery (primary + product.image rows) — only populated on a single-product `detail`
   * read (see OdooPort.searchProducts); a plain list/search read leaves this undefined to stay
   * lightweight, same as `description` already does implicitly via TEMPLATE_LIST_FIELDS. */
  media?: OdooProductMediaItem[];
  variants: OdooVariantInfo[];
}


export interface OfferRow {
  id: string;
  dealer_id: string;
  title: string;
  body: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

/** What a `dealer_manager` admin may touch. dealer_ids = null means every dealer. */
export interface AdminGrantRow {
  auth_user_id: string;
  dealer_ids: string[] | null;
  can_manage_pricing: boolean;
  granted_by: string | null;
  updated_at: string;
}

/** Real Odoo delivery/fulfillment facts only — never a fabricated "Shipped"/"Delivered" state.
 * Mirrors the same stock.picking fields `customer-order-detail` already proves work on this
 * instance (see Documentations MD/dealer-order-tracking.md). */
export interface DeliveryInfo {
  state: string;
  doneAt: string | null;
  trackingRef: string | null;
  trackingUrl: string | null;
}

export interface InsightItem {
  order_id: string;
  created_at: string;
  odoo_variant_id: number;
  product_name: string;
  quantity: number;
  line_total_paise: number;
}

export const SUPPORT_CATEGORIES = ["order", "delivery", "product", "pricing", "payment", "account", "other"] as const;
export const SUPPORT_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export const SUPPORT_STATUSES = ["open", "in_progress", "resolved"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export interface SupportRequestRow {
  id: string;
  request_number: number;
  dealer_id: string;
  created_by: string | null;
  /** Email or mobile number of the dealer user who raised it. */
  contact: string;
  category: SupportCategory;
  priority: SupportPriority;
  subject: string;
  description: string;
  order_number: string | null;
  status: SupportStatus;
  /** Delite's latest reply, visible to the dealer. */
  reply: string | null;
  created_at: string;
  updated_at: string;
}

export const PRODUCT_REQUEST_STATUSES = ["pending", "changes_needed", "rejected", "publishing", "approved", "archived"] as const;
export type ProductRequestStatus = (typeof PRODUCT_REQUEST_STATUSES)[number];
/** What an admin can decide about a dealer's product, and what a dealer can do. Names in the activity log. */
export const PRODUCT_DECISIONS = ["product.approved", "product.changes_requested", "product.rejected", "product.archived", "product.unarchived", "product.shown", "product.hidden", "product.kept"] as const;
/** An approval, archive or unarchive that Odoo refused: nothing changed, but the admin did try. */
export const PRODUCT_REFUSED = "product.odoo_refused";
export const PRODUCT_DEALER_EVENTS = ["product.submitted", "product.updated", "product.deleted", "product.removal_asked", "product.removal_cancelled"] as const;
/** Decides what the admin's product history shows; see the migration 20261229090000. */
export interface ProductBinRow {
  request_id: string;
  dealer_id: string;
  upto: number;
  purged_upto: number;
  deleted_at: string | null;
  deleted_by: string | null;
}
export const WEBSITE_PRODUCT_STATES = ["live", "hidden", "archived"] as const;
export type WebsiteProductState = (typeof WEBSITE_PRODUCT_STATES)[number];
/** A product as the admin Products page lists it. */
export interface WebsiteProduct {
  templateId: number;
  name: string;
  sku: string | null;
  pricePaise: number;
  imageUrl: string | null;
  vehicle: string | null;
  brand: string | null;
  variants: number;
  /** SKUs of its variants that differ from `sku`, for searching. Only in the whole list. */
  variantSkus?: string;
  state: WebsiteProductState | "deleted";
}
export const PRODUCT_VEHICLES = ["car", "bike", "both"] as const;
export type ProductVehicle = (typeof PRODUCT_VEHICLES)[number];
export const GST_RATES = [0, 5, 12, 18, 28, 40] as const;

/** A product a dealer offers to sell on Delite. */
export interface ProductRequestRow {
  id: string;
  request_number: number;
  dealer_id: string;
  created_by: string | null;
  status: ProductRequestStatus;
  name: string;
  description: string;
  sku: string | null;
  barcode: string | null;
  vehicle: ProductVehicle;
  /** Odoo website category ids; the names are copied for display. A brand without an id is only text. */
  brand_id: number | null;
  brand_name: string | null;
  type_id: number | null;
  type_name: string | null;
  fits: string | null;
  /** What the dealer wants from Delite, before GST. Never shown to shoppers. */
  dealer_price_paise: number;
  gst_rate: number;
  hsn_code: string | null;
  quantity: number;
  weight_grams: number | null;
  /** Paths in the private `dealer-product-photos` bucket; the first is the main photo. */
  photos: string[];
  selling_price_paise: number | null;
  /** Delite's reason for sending it back or rejecting it, visible to the dealer. */
  admin_note: string | null;
  /** The dealer asked to take an approved product off the website and waits for an answer. */
  removal_reason: string | null;
  odoo_template_id: number | null;
  published: boolean;
  /** Admin only: why Odoo refused the last approval. */
  last_error: string | null;
  created_at: string;
  updated_at: string;
}
