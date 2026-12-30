// supabase/functions/_shared/dealer/engine.ts
//
// The dealer-portal business engine. ALL rules live here — tenant isolation, entitlement vs price,
// publish/overlap/volume tiers, quoting, idempotent ordering, credit limits, team users, session
// revocation, rollout flag, audit — behind the ports in ports.ts. The Edge Functions authenticate the
// caller and hand this engine a trusted identity; the engine never accepts a dealer id from a
// dealer-facing payload. See Documentations MD/dealer-portal.md.

import { isPortalSite, isReservedSlug, PORTAL_SLUG_RE, type PortalSite } from "./portalAddress.ts";
import { matchesSearch } from "../search.ts";
import { DealerError } from "./errors.ts";
import { isMobileLoginEmail, mobileLoginEmail, normalizeMobile } from "./mobile.ts";
import { activeTiers, adjustPaiseByPercent, checkReadiness, planPublish, resolveActiveRule, rupeesToPaise, validatePriceInput } from "./pricing.ts";
import { parsePriceCsv, istDay, PRICE_CSV_MAX_CHARS, PRICE_CSV_MAX_ROWS, type PriceRowEdit } from "./csv.ts";
import { createProductRequests } from "./productRequests.ts";
import { createWebsiteProducts } from "./websiteProducts.ts";
import { buildDealerQuote, computeLineMoney, type DealerQuote, type DealerQuoteLine } from "./quote.ts";
import {
  asPayload,
  intArray,
  optBool,
  optGstin,
  optInt,
  optMediaPath,
  optPhone,
  optStr,
  pageParams,
  parseAddress,
  reqAccent,
  reqEmail,
  reqInt,
  reqStr,
  reqUuid,
  validIdempotencyKey,
  type Payload,
} from "./payload.ts";
import type { DealerAccount, EngineDeps, NewAccess, NewAudit, NewRule } from "./ports.ts";
import type { OnlinePaymentRow } from "./types.ts";
import { SUPPORT_CATEGORIES, SUPPORT_PRIORITIES, SUPPORT_STATUSES, type SupportRequestRow, type SupportStatus } from "./types.ts";
import {
  MANUAL_TRACKING_MILESTONES,
  type AccessRow,
  type Address,
  type AuditRow,
  type DealerRow,
  type DealerStatus,
  type DealerUserRow,
  type DeliveryInfo,
  type OdooProductSummary,
  type OdooVariantInfo,
  type OfferRow,
  type OrderItemRow,
  type OrderMilestone,
  type OrderRow,
  type OrderStatus,
  type PriceRuleRow,
} from "./types.ts";

export type AdminRoleName = "owner" | "admin" | "support" | "dealer_manager" | string;

export interface AdminScope {
  /** True = every dealer; otherwise only `dealerIds`. */
  all: boolean;
  dealerIds: string[];
  pricing: boolean;
}

export interface AdminActor {
  id: string;
  role: AdminRoleName;
  requestId?: string;
  /** Filled in by callAdmin; handlers read it. */
  scope?: AdminScope;
}

export interface DealerSession {
  dealer: DealerRow;
  user: DealerUserRow;
  requestId?: string;
}

/** Explicit, separate capabilities (spec §2: pricing management is its own permission, never implied by
 * "can open the admin"). `dealer_manager` holds none of the pricing/portal/roles capabilities by default:
 * pricing comes only from an explicit per-user grant, and dealers are limited to the granted set. The
 * spec's "catalogue manager" is the existing `merchandising` admin role, which has no dealer access: it may only
 * look at the Products page. */
export type Capability = "dealers.view" | "dealers.manage" | "pricing.manage" | "orders.view" | "orders.manage" | "support.manage" | "products.view" | "products.manage" | "roles.manage";

const ROLE_CAPABILITIES: Record<string, Capability[]> = {
  owner: ["dealers.view", "dealers.manage", "pricing.manage", "orders.view", "orders.manage", "support.manage", "products.view", "products.manage", "roles.manage"],
  admin: ["dealers.view", "dealers.manage", "pricing.manage", "orders.view", "orders.manage", "support.manage", "products.view", "products.manage"],
  dealer_manager: ["dealers.view", "dealers.manage", "orders.view", "orders.manage", "support.manage"],
  support: ["dealers.view", "orders.view", "support.manage"],
  merchandising: ["products.view"],
};

const ALLOWED_TRANSITIONS: Record<DealerStatus, DealerStatus[]> = {
  draft: ["invited", "archived"],
  invited: ["active", "suspended", "archived"],
  active: ["suspended", "archived"],
  suspended: ["active", "invited", "archived"],
  archived: [],
};

const ODOO_STATE_TO_STATUS: Record<string, OrderStatus> = {
  draft: "quotation",
  sent: "quotation",
  sale: "confirmed",
  done: "completed",
  cancel: "cancelled",
};

/** Order-lifecycle events a dealer may see in their own timeline/notifications — never
 * `order.sync_failed` (its `newValue.error` can carry internal Odoo/network error text) or any
 * `security.*` event. Admins see every event; this allowlist only narrows the dealer-facing view. */
const DEALER_SAFE_ORDER_EVENTS = new Set(["order.placed", "order.synced", "order.accepted", "order.rejected", "order.status_changed", "order.tracking_updated", "order.payment_received", "order.payment_undone"]);
/** Of those, the ones worth a bell notification (placing your own order isn't "news" to you). */
const DEALER_NOTIFIABLE_EVENTS = new Set(["order.accepted", "order.rejected", "order.status_changed", "order.payment_received"]);

const EXPIRING_SOON_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_CART_QTY = 100_000;
const MAX_CART_LINES = 200;
const MAX_TEAM = 10;
const PENDING_STALE_MS = 15 * 60 * 1000;

/** Actions whose `id` payload field IS a dealer id (everything else uses `dealerId`). */
/** Admin changes a signed-in dealer should see at once. Drafts are left out: the dealer can't see them. */
const CHANGES_DEALER_VIEW = new Set(["catalog.assign", "catalog.unassign", "catalog.updateAccess", "catalog.updateAccessMany", "prices.publish", "prices.revert", "prices.removeTier", "prices.copyFrom", "prices.importCommit", "offers.save", "offers.delete", "dealers.update", "dealers.branding", "dealers.deliteMarkAll", "dealers.setStatus", "dealers.bulkSuspend"]);

const reqDeliteMark = (v: string | null): "footer" | "header" | "none" => {
  if (v === "footer" || v === "header" || v === "none") return v;
  throw new DealerError("VALIDATION", "Choose footer, header or none for the Delite Auto logo");
};

const ID_IS_DEALER = new Set(["dealers.get", "dealers.update", "dealers.branding", "dealers.setStatus", "dealers.invite", "dealers.addUser", "dealers.setUserStatus", "dealers.setUserName", "dealers.editUser", "dealers.sendReset", "dealers.whatsappDraft", "dealers.revokeSessions"]);

export interface DealerEngine {
  callAdmin(actor: AdminActor, action: string, payload: unknown): Promise<unknown>;
  callDealer(session: DealerSession, action: string, payload: unknown): Promise<unknown>;
  /** `tokenIssuedAtSec` = the `iat` claim of the caller's verified access token (for session revocation). */
  resolveSession(authUserId: string, requestId?: string, tokenIssuedAtSec?: number, account?: DealerAccount): Promise<DealerSession>;
  /** What resolveSession starts with, so a caller can fetch it while it still checks the token. Grants nothing. */
  findAccount(authUserId: string): Promise<DealerAccount>;
  recordDenied(args: { actorId: string | null; reason: string; requestId?: string }): Promise<void>;
  /** Unauthenticated: only what a dealer's own branded landing/login page may show. null = no such portal. */
  publicBrand(slug: string): Promise<PublicBrand | null>;
  /** The account email behind a dealer user's mobile number, for sign-in. Never sent to the caller. */
  emailForMobile(rawPhone: string): Promise<string | null>;
  /** Razorpay says this payment is captured (the webhook calls this). `found: false` = not a dealer order payment, so the
   * caller carries on with its other handling. Safe to repeat: a payment is only ever applied once. */
  settleOnlinePayment(args: { razorpayOrderId: string; razorpayPaymentId: string; amountPaise: number | null; method: string | null }): Promise<{ found: boolean; settled?: boolean; duplicate?: boolean; mismatch?: boolean }>;
  /** Razorpay says an attempt failed (the webhook calls this). */
  failOnlinePayment(args: { razorpayOrderId: string; reason: string | null }): Promise<{ found: boolean }>;
}

export interface PublicBrand {
  slug: string;
  displayName: string;
  logoPath: string | null;
  coverPath: string | null;
  accentColor: string;
  tagline: string | null;
  welcomeText: string | null;
}

export function parsePortalSlug(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") throw new DealerError("VALIDATION", "Portal address must be text");
  const slug = raw.trim().toLowerCase();
  if (!PORTAL_SLUG_RE.test(slug)) throw new DealerError("VALIDATION", "Portal address must be 3–30 characters: letters, numbers and hyphens, not starting or ending with a hyphen");
  if (isReservedSlug(slug)) throw new DealerError("VALIDATION", "That portal address is reserved — choose another");
  return slug;
}

function reqPortalSite(raw: unknown): PortalSite {
  if (!isPortalSite(raw)) throw new DealerError("VALIDATION", "Choose the Delite or 4N Mats address");
  return raw;
}

type AdminHandler = (actor: AdminActor, p: Payload) => Promise<unknown>;
type DealerHandler = (s: DealerSession, p: Payload) => Promise<unknown>;

export function createDealerEngine(deps: EngineDeps): DealerEngine {
  const { repo, odoo, auth } = deps;
  const now = (): Date => (deps.now ? deps.now() : new Date());
  const random = deps.random ?? Math.random;

  // ------------------------------------------------------------------------------------------
  // shared helpers
  // ------------------------------------------------------------------------------------------

  async function audit(args: {
    dealerId: string | null;
    actorType: "admin" | "dealer" | "system";
    actorId: string | null;
    event: string;
    entity?: string;
    entityId?: string;
    oldValue?: unknown;
    newValue?: unknown;
    requestId?: string;
  }): Promise<void> {
    await repo.appendAudit({
      dealer_id: args.dealerId,
      actor_type: args.actorType,
      actor_id: args.actorId,
      event_type: args.event,
      entity: args.entity ?? null,
      entity_id: args.entityId ?? null,
      old_value: args.oldValue ?? null,
      new_value: args.newValue ?? null,
      request_id: args.requestId ?? null,
    });
  }

  async function mustDealer(id: string): Promise<DealerRow> {
    const dealer = await repo.getDealer(id);
    if (!dealer) throw new DealerError("NOT_FOUND", "Dealer not found");
    return dealer;
  }

  function assertTransition(from: DealerStatus, to: DealerStatus): void {
    if (!ALLOWED_TRANSITIONS[from].includes(to)) throw new DealerError("CONFLICT", `A ${from} dealer cannot become ${to}`);
  }

  /** An archived dealer is read-only: nothing about its logins changes until it is unarchived. */
  function assertNotArchived(dealer: DealerRow): void {
    if (dealer.status === "archived") throw new DealerError("CONFLICT", "This dealer is archived. Unarchive it first");
  }

  function genDealerCode(displayName: string): string {
    const letters = displayName.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3).padEnd(3, "X");
    const digits = String(Math.floor(random() * 9000) + 1000);
    return `${letters}-${digits}`;
  }

  function priceView(rule: PriceRuleRow | null) {
    return rule
      ? { id: rule.id, minQty: rule.min_quantity ?? 1, pricePaise: rule.unit_price_paise, taxBasis: rule.tax_basis, startsAt: rule.starts_at, endsAt: rule.ends_at, note: rule.deal_note, version: rule.version, status: rule.status }
      : null;
  }

  function snapshotAccess(a: Pick<AccessRow, "odoo_variant_id" | "is_visible" | "is_orderable" | "minimum_quantity" | "quantity_multiple">) {
    return { variantId: a.odoo_variant_id, visible: a.is_visible, orderable: a.is_orderable, min: a.minimum_quantity, multiple: a.quantity_multiple };
  }

  async function variantInfoOrThrow(ids: number[]): Promise<Map<number, OdooVariantInfo>> {
    try {
      return await odoo.getVariantInfo(ids);
    } catch {
      throw new DealerError("ODOO_UNAVAILABLE", "The product catalogue is temporarily unavailable — please try again shortly");
    }
  }

  async function wrapOdoo<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof DealerError) throw err;
      throw new DealerError("ODOO_UNAVAILABLE", "The product catalogue is temporarily unavailable — please try again shortly");
    }
  }

  /** Overlay DRAFT rules over the active ones (admin "preview as dealer" shows what publishing would
   * produce; the real dealer API never sees drafts). Per variant+tier, a draft replaces the active rule. */
  function effectiveRules(rules: PriceRuleRow[], includeDrafts: boolean): PriceRuleRow[] {
    if (!includeDrafts) return rules.filter((r) => r.status === "active");
    const drafts = rules.filter((r) => r.status === "draft");
    const draftKeys = new Set(drafts.map((d) => `${d.odoo_variant_id}:${d.min_quantity ?? 1}`));
    const past = new Date(0).toISOString();
    return [
      ...rules.filter((r) => r.status === "active" && !draftKeys.has(`${r.odoo_variant_id}:${r.min_quantity ?? 1}`)),
      ...drafts.map((d) => ({ ...d, status: "active" as const, starts_at: d.starts_at ?? past })),
    ];
  }

  function shippingFor(dealer: DealerRow): { paise: number; label: string } {
    if (dealer.shipping_policy === "free") return { paise: 0, label: "Free" };
    if (dealer.shipping_policy === "flat") return { paise: dealer.flat_shipping_paise, label: "Flat rate" };
    return { paise: 0, label: "As agreed with Delite" };
  }

  function parseTerms(p: Payload): Partial<DealerRow> {
    const out: Partial<DealerRow> = {};
    if ("purchaseMethod" in p) {
      const v = reqStr(p, "purchaseMethod", 20, "Order method");
      if (v !== "request_order" && v !== "po_required") throw new DealerError("VALIDATION", "Order method must be request_order or po_required");
      out.purchase_method = v;
    }
    if ("shippingPolicy" in p) {
      const v = reqStr(p, "shippingPolicy", 20, "Shipping policy");
      if (v !== "as_agreed" && v !== "free" && v !== "flat") throw new DealerError("VALIDATION", "Shipping policy must be as_agreed, free or flat");
      out.shipping_policy = v;
    }
    if ("flatShippingPaise" in p) out.flat_shipping_paise = reqInt(p, "flatShippingPaise", 0, 10_000_000, "Flat shipping");
    if ("paymentTerms" in p) out.payment_terms = optStr(p, "paymentTerms", 120, "Payment terms");
    if ("creditLimitPaise" in p) out.credit_limit_paise = p.creditLimitPaise === null || p.creditLimitPaise === "" ? null : reqInt(p, "creditLimitPaise", 1, 100_000_000_000, "Credit limit");
    return out;
  }

  function assertTermsConsistent(d: Pick<DealerRow, "shipping_policy" | "flat_shipping_paise">): void {
    if (d.shipping_policy === "flat" && !(d.flat_shipping_paise > 0)) throw new DealerError("VALIDATION", "A flat shipping rate needs an amount greater than zero");
  }

  /** The dealer's own Delite contact; only keys present in the request are changed. */
  const parseSupport = (p: Payload): Partial<DealerRow> => {
    const out: Partial<DealerRow> = {};
    if ("supportName" in p) out.support_name = optStr(p, "supportName", 120, "Support contact name");
    if ("supportEmail" in p) out.support_email = optStr(p, "supportEmail", 200, "Support email") ? reqEmail(p, "supportEmail", "Support email") : null;
    if ("supportPhone" in p) out.support_phone = optPhone(p, "supportPhone");
    return out;
  };

  const termsView = (d: DealerRow) => ({ purchaseMethod: d.purchase_method, shippingPolicy: d.shipping_policy, flatShippingPaise: d.flat_shipping_paise, paymentTerms: d.payment_terms, creditLimitPaise: d.credit_limit_paise });

  const inScope = (actor: AdminActor, dealerId: string): boolean => !actor.scope || actor.scope.all || actor.scope.dealerIds.includes(dealerId);
  const scopeIds = (actor: AdminActor): string[] | undefined => (!actor.scope || actor.scope.all ? undefined : actor.scope.dealerIds);

  // ------------------------------------------------------------------------------------------
  // the dealer-facing catalogue — assignment-scoped BEFORE any product data is fetched
  // ------------------------------------------------------------------------------------------

  interface CatalogOptions {
    q?: string | null;
    page: number;
    pageSize: number;
    includeDrafts?: boolean;
    templateId?: number;
    featuredOnly?: boolean;
    categoryId?: number | null;
    /** The product's company (an Odoo brand category). Combines with `categoryId`. */
    companyId?: number | null;
    /** Related-products fetch: restrict to this dealer's OTHER assigned products, never the one being viewed. */
    excludeTemplateId?: number;
  }

  async function assignedTemplates(dealer: DealerRow, opts: { templateId?: number; featuredOnly?: boolean } = {}) {
    const [allAccess, allRules, branding] = await Promise.all([repo.listAccess(dealer.id), repo.listRules(dealer.id), repo.getBranding(dealer.id)]);
    let access = allAccess.filter((a) => a.is_visible);
    if (opts.templateId !== undefined) access = access.filter((a) => a.odoo_template_id === opts.templateId);
    if (opts.featuredOnly) {
      const featured = access.filter((a) => a.featured_rank !== null).sort((a, b) => (a.featured_rank ?? 0) - (b.featured_rank ?? 0));
      if (featured.length > 0) access = featured;
    }
    const ordered: number[] = [];
    for (const a of [...access].sort((x, y) => x.product_name.localeCompare(y.product_name))) if (!ordered.includes(a.odoo_template_id)) ordered.push(a.odoo_template_id);
    return { access, allRules, branding, ordered };
  }

  async function buildCatalog(dealer: DealerRow, opts: CatalogOptions) {
    const { access, allRules, branding, ordered } = await assignedTemplates(dealer, opts);
    const showPublic = branding?.show_public_price ?? false;
    const rules = effectiveRules(allRules, opts.includeDrafts ?? false);

    let orderedTemplates = opts.excludeTemplateId !== undefined ? ordered.filter((id) => id !== opts.excludeTemplateId) : ordered;
    const wanted = [opts.categoryId, opts.companyId].filter((id): id is number => !!id);
    if (orderedTemplates.length > 0 && wanted.length > 0) {
      // Category navigation is scoped to the dealer's own assigned products — never the master catalogue.
      const cats = await wrapOdoo(() => odoo.templateCategories(orderedTemplates));
      orderedTemplates = orderedTemplates.filter((id) => wanted.every((w) => (cats.get(id) ?? []).some((c) => c.id === w)));
    }
    if (orderedTemplates.length === 0) return { items: [], page: opts.page, pageSize: opts.pageSize, total: 0, totalPages: 1 };

    const offset = (opts.page - 1) * opts.pageSize;
    let products: OdooProductSummary[];
    let total: number;
    if (opts.q) {
      // Scoped by the assigned template ids IN the Odoo query — a search can never surface an
      // unassigned product, its count, or its suggestion (FR-11).
      const res = await wrapOdoo(() => odoo.searchProducts({ text: opts.q ?? undefined, templateIds: orderedTemplates, offset, limit: opts.pageSize }));
      products = res.items;
      total = res.total;
    } else {
      const slice = orderedTemplates.slice(offset, offset + opts.pageSize);
      // A single-product fetch (catalog.get) is the only caller that needs the real Odoo
      // description — plain listings (incl. the dashboard's featured strip) stay lightweight.
      const detail = opts.templateId !== undefined;
      const res = slice.length ? await wrapOdoo(() => odoo.searchProducts({ templateIds: slice, offset: 0, limit: slice.length, detail })) : { items: [] as OdooProductSummary[] };
      const byId = new Map(res.items.map((p) => [p.templateId, p]));
      products = slice.map((id) => byId.get(id)).filter((p): p is OdooProductSummary => !!p);
      total = orderedTemplates.length;
    }

    const accessByVariant = new Map(access.map((a) => [a.odoo_variant_id, a]));
    const t = now();
    const items = products
      .map((product) => {
        const variants = product.variants
          .filter((v) => accessByVariant.has(v.variantId))
          .map((v) => {
            const a = accessByVariant.get(v.variantId)!;
            const rule = resolveActiveRule(rules, v.variantId, t, a.minimum_quantity);
            const outOfStock = v.inventoryTracked === true && v.inStock === false;
            const reason = !v.purchasable ? "unavailable" : outOfStock ? "out_of_stock" : !a.is_orderable ? "not_orderable" : !rule ? "no_price" : null;
            return {
              variantId: v.variantId,
              sku: v.sku ?? a.sku,
              name: v.name,
              attributes: v.attributes,
              pricePaise: rule ? rule.unit_price_paise : null,
              taxBasis: rule ? rule.tax_basis : null,
              tiers: activeTiers(rules, v.variantId, t).map((r) => ({ minQty: r.min_quantity ?? 1, pricePaise: r.unit_price_paise })),
              orderable: reason === null,
              unavailableReason: reason,
              minQty: a.minimum_quantity,
              qtyMultiple: a.quantity_multiple,
              publicPricePaise: showPublic ? v.publicPricePaise : null,
            };
          });
        const prices = variants.map((v) => v.pricePaise).filter((p): p is number => p !== null);
        return {
          templateId: product.templateId,
          name: product.name,
          sku: product.sku,
          imageUrl: product.imageUrl,
          media: product.media ?? [],
          categories: product.categories,
          description: product.description ?? null,
          fromPricePaise: prices.length ? Math.min(...prices) : null,
          variants,
        };
      })
      .filter((p) => p.variants.length > 0);

    return { items, page: opts.page, pageSize: opts.pageSize, total, totalPages: Math.max(1, Math.ceil(total / opts.pageSize)) };
  }

  /** Every product this dealer can see, in short form, for the search bar to search in the browser.
   * Same rules and prices as the catalogue itself. */
  async function searchIndex(dealer: DealerRow, includeDrafts = false) {
    const { items } = await buildCatalog(dealer, { page: 1, pageSize: 5000, includeDrafts });
    return {
      items: items.map((p) => ({
        templateId: p.templateId,
        name: p.name,
        skus: [...new Set([p.sku, ...p.variants.map((v) => v.sku)].filter((s): s is string => !!s))],
        imageUrl: p.imageUrl,
        category: p.categories[0] ?? null,
        fromPricePaise: p.fromPricePaise,
        taxBasis: p.variants.find((v) => v.pricePaise !== null)?.taxBasis ?? null,
        variantCount: p.variants.length,
      })),
    };
  }

  /** Dealer-only "More products in your catalogue" rail for the product-detail page (spec §product
   * detail). Restricted server-side to THIS dealer's own assigned+visible catalogue (via
   * buildCatalog -> assignedTemplates(dealer), never another dealer's assignments or the public
   * list price) and never the product currently being viewed. Hidden entirely (empty array)
   * unless the dealer has at least 2 eligible assigned products total AND at least one OTHER one
   * can actually be recommended (has a real, orderable variant — not just "assigned"). Best-effort:
   * a failure here must never fail the product-detail read itself (same contract as
   * decorateQuote's image lookup below). */
  const RELATED_PRODUCTS_LIMIT = 8;
  async function buildRelatedProducts(dealer: DealerRow, currentTemplateId: number) {
    try {
      const { ordered } = await assignedTemplates(dealer);
      if (ordered.length < 2) return [];
      const otherIds = ordered.filter((id) => id !== currentTemplateId);
      if (otherIds.length === 0) return [];
      const res = await buildCatalog(dealer, { page: 1, pageSize: Math.min(otherIds.length, RELATED_PRODUCTS_LIMIT), excludeTemplateId: currentTemplateId });
      return res.items.filter((p) => p.variants.some((v) => v.orderable)).slice(0, RELATED_PRODUCTS_LIMIT);
    } catch {
      return [];
    }
  }

  // ------------------------------------------------------------------------------------------
  // cart / quote
  // ------------------------------------------------------------------------------------------

  async function quoteForCart(dealer: DealerRow) {
    const [cart, access, rules] = await Promise.all([repo.listCart(dealer.id), repo.listAccess(dealer.id), repo.listRules(dealer.id, { statuses: ["active"] })]);
    const variants = cart.length ? await variantInfoOrThrow(cart.map((c) => c.odoo_variant_id)) : new Map<number, OdooVariantInfo>();
    const shipping = shippingFor(dealer);
    const quote = await buildDealerQuote({
      lines: cart.map((c) => ({ variantId: c.odoo_variant_id, quantity: c.quantity, quotedPricePaise: c.quoted_price_paise })),
      access,
      rules,
      variants,
      now: now(),
      shippingPaise: cart.length ? shipping.paise : 0,
    });
    return { quote, cart, access, variants, shipping };
  }

  async function decorateQuote(quote: DealerQuote, variants: Map<number, OdooVariantInfo>, dealer: DealerRow, shippingLabel: string) {
    const templateIds = [...new Set(quote.lines.map((l) => l.templateId).filter((x): x is number => x !== null))];
    const images = new Map<number, string | null>();
    if (templateIds.length) {
      try {
        const res = await odoo.searchProducts({ templateIds, offset: 0, limit: templateIds.length });
        for (const p of res.items) images.set(p.templateId, p.imageUrl);
      } catch {
        /* images are decoration only — never fail a quote over them */
      }
    }
    const used = quote.lines.length ? await repo.sumOpenOrders(dealer.id) : 0;
    return {
      ...quote,
      shippingLabel,
      purchaseMethod: dealer.purchase_method,
      paymentTerms: dealer.payment_terms,
      credit: dealer.credit_limit_paise ? { limitPaise: dealer.credit_limit_paise, usedPaise: used, availablePaise: Math.max(0, dealer.credit_limit_paise - used), wouldExceed: used + quote.totalPaise > dealer.credit_limit_paise } : null,
      lines: quote.lines.map((l: DealerQuoteLine) => ({
        ...l,
        imageUrl: l.templateId !== null ? (images.get(l.templateId) ?? null) : null,
        attributes: variants.get(l.variantId)?.attributes ?? [],
      })),
    };
  }

  // ------------------------------------------------------------------------------------------
  // Odoo sync of a stored order (placement, admin retry, automatic retry)
  // ------------------------------------------------------------------------------------------

  async function syncOrderToOdoo(dealer: DealerRow, order: OrderRow, items: OrderItemRow[], actor: { type: "dealer" | "admin" | "system"; id: string | null }): Promise<OrderRow> {
    try {
      const infos = await odoo.getVariantInfo(items.map((i) => i.odoo_variant_id));
      const lines = items.map((item) => {
        const info = infos.get(item.odoo_variant_id);
        if (!info) throw new Error(`Variant ${item.odoo_variant_id} is not mapped in Odoo`);
        const money = computeLineMoney(item.unit_price_paise, item.quantity, item.tax_basis, info.taxes);
        if (!money.ok) throw new Error(`Unsupported tax configuration for variant ${item.odoo_variant_id}`);
        return { variantId: item.odoo_variant_id, quantity: item.quantity, unitPrice: money.odooUnitPrice };
      });
      let partnerId = dealer.linked_odoo_partner_id;
      if (!partnerId) {
        partnerId = await odoo.ensurePartner(dealer);
        await repo.updateDealer(dealer.id, { linked_odoo_partner_id: partnerId });
        await audit({ dealerId: dealer.id, actorType: "system", actorId: null, event: "odoo.partner_linked", entity: "dealer", entityId: dealer.id, newValue: { partnerId } });
      }
      const a = order.shipping_address;
      const shipTo = [a.name, a.phone, a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(", ");
      const note = [`Dealer order ${order.order_number}`, order.po_reference ? `Dealer PO: ${order.po_reference}` : null, dealer.payment_terms ? `Terms: ${dealer.payment_terms}` : null, shipTo ? `Ship to: ${shipTo}` : null, order.notes].filter(Boolean).join("\n");
      const created = await odoo.createQuotation({ partnerId, clientOrderRef: order.order_number, lines, note });
      const updated = await repo.updateOrder(order.id, { status: "quotation", odoo_sale_order_id: created.saleOrderId, odoo_order_name: created.name, last_sync_error: null });
      await audit({ dealerId: dealer.id, actorType: actor.type, actorId: actor.id, event: "order.synced", entity: "order", entityId: order.id, newValue: { odooOrder: created.name } });
      return updated;
    } catch (err) {
      const message = (err instanceof Error ? err.message : "Unknown error").slice(0, 300);
      const updated = await repo.updateOrder(order.id, { retry_count: order.retry_count + 1, last_sync_error: message });
      await audit({ dealerId: dealer.id, actorType: actor.type, actorId: actor.id, event: "order.sync_failed", entity: "order", entityId: order.id, newValue: { error: message } });
      return updated;
    }
  }

  /**
   * Fire a promise off the request's critical path. On a real Edge Function isolate, `EdgeRuntime`
   * keeps it running after the response is sent (same pattern already used by catalog-media's
   * cache-fill — see Documentations MD/product-media-cache.md); in environments without it
   * (Vitest, etc.) there's no background-task support, so it just awaits inline — behavior for
   * tests is unchanged (perf pass: see Documentations MD/dealer-portal-performance-2026-12.md).
   */
  async function background(promise: Promise<unknown>): Promise<void> {
    // deno-lint-ignore no-explicit-any
    const runtime = globalThis as any;
    if (typeof runtime.EdgeRuntime?.waitUntil === "function") {
      runtime.EdgeRuntime.waitUntil(promise.catch(() => {}));
    } else {
      await promise;
    }
  }

  /** Automatic retry (spec §11 "retry queue"): orders stuck in pending_sync are re-sent with exponential
   * backoff (1, 2, 4 … 60 min) whenever someone lists orders — no separate worker needed, and the real
   * Odoo port is idempotent on the order number so a retry can never create a second quotation. */
  async function retryDue(dealerIds?: string[], max = 2): Promise<number> {
    let done = 0;
    for (const o of await repo.listPendingSync(20, dealerIds)) {
      if (done >= max) break;
      if (o.retry_count >= 12) continue;
      const waitMs = Math.min(60, 2 ** Math.max(0, o.retry_count - 1)) * 60_000;
      if (o.retry_count > 0 && now().getTime() - Date.parse(o.updated_at) < waitMs) continue;
      const dealer = await repo.getDealer(o.dealer_id);
      if (!dealer) continue;
      await syncOrderToOdoo(dealer, o, await repo.listOrderItems(o.id), { type: "system", id: null });
      done++;
    }
    return done;
  }

  /** Best-effort "something changed" push — never throws, never carries order/dealer content (see
   * RealtimePort). A failure here must never fail the action that triggered it. */
  async function notifyRealtime(channel: string, event: string, payload: Record<string, unknown>): Promise<void> {
    if (!deps.realtime) return;
    try {
      await deps.realtime.publish(channel, event, payload);
    } catch {
      /* best-effort only */
    }
  }

  async function refreshOrderStatus(dealerId: string, order: OrderRow): Promise<OrderRow> {
    if (!order.odoo_sale_order_id || order.status === "completed" || order.status === "cancelled" || order.status === "pending_sync") return order;
    try {
      const states = await odoo.getOrderStates([order.odoo_sale_order_id]);
      const mapped = ODOO_STATE_TO_STATUS[states.get(order.odoo_sale_order_id)?.state ?? ""];
      if (mapped && mapped !== order.status) {
        const updated = await repo.updateOrder(order.id, { status: mapped });
        await audit({ dealerId, actorType: "system", actorId: null, event: "order.status_changed", entity: "order", entityId: order.id, oldValue: { status: order.status }, newValue: { status: mapped } });
        await notifyRealtime(`dealer-orders:${dealerId}`, "order_updated", { orderId: order.id, orderNumber: updated.order_number, status: mapped });
        return updated;
      }
    } catch {
      /* status is best-effort — never fail a read because Odoo is slow */
    }
    return order;
  }

  /** Real Odoo fulfillment facts only (see DeliveryInfo) — one entry per shipment, best-effort,
   * never fails an order read. */
  async function fetchDeliveries(order: OrderRow): Promise<DeliveryInfo[]> {
    if (!order.odoo_sale_order_id || order.status === "pending_sync" || order.status === "quotation") return [];
    try {
      return await odoo.getDelivery(order.odoo_sale_order_id);
    } catch {
      return [];
    }
  }

  /** A confirmed order waits here until its payment is marked as received. Orders that already had a
   * stage when this rule came in carry on. */
  const paymentLocked = (order: OrderRow) => order.status === "confirmed" && !order.payment_received_at && !order.tracking_milestone;

  /** What an order says about its payment, the same for the dealer and the admin. Orders marked as paid before
   * online payment existed have no method or amount saved: they were marked by hand, for the whole total. */
  function paymentView(order: OrderRow) {
    if (!order.payment_received_at) return null;
    return { method: order.payment_method ?? "manual", amountPaise: order.payment_amount_paise ?? order.total_paise, reference: order.payment_reference, receivedAt: order.payment_received_at };
  }

  /** Every online attempt on an order, for the admin only (the dealer sees the result, not the attempts). */
  const onlinePaymentView = (r: OnlinePaymentRow) => ({ id: r.id, status: r.status, amountPaise: r.amount_paise, method: r.method, razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, failureReason: r.failure_reason, paidVia: r.paid_via, createdAt: r.created_at, paidAt: r.paid_at });

  /** The dealer's own order. Someone else's order is indistinguishable from a missing one. */
  async function ownOrder(s: DealerSession, id: string): Promise<OrderRow> {
    const order = await repo.getOrder(id);
    if (!order || order.dealer_id !== s.dealer.id) {
      if (order) await audit({ dealerId: s.dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event: "security.cross_tenant_denied", entity: "order", entityId: order.id, requestId: s.requestId });
      throw new DealerError("NOT_FOUND", "Order not found");
    }
    return order;
  }

  /**
   * Money that Razorpay confirms for one of our payment rows: marks the row paid and unlocks the order, once.
   * Safe to run any number of times for the same payment, and from the browser and the webhook at the same time:
   * the row is claimed with a conditional update and the order is marked with a conditional update, so only one
   * request ever applies it. If a request dies half way (row paid, order not yet), the next one finishes the job.
   * `duplicate`: the order was already paid (by hand, or by another payment), so this money is extra and needs a refund.
   */
  async function settlePayment(payment: OnlinePaymentRow, a: { razorpayPaymentId: string; method: string | null; via: "browser" | "webhook"; actor: { type: "dealer" | "system"; id: string | null }; requestId?: string }): Promise<{ order: OrderRow; duplicate: boolean }> {
    const t = now().toISOString();
    const claimed = await repo.updateOnlinePaymentIf(payment.id, ["created", "failed"], { status: "paid", razorpay_payment_id: a.razorpayPaymentId, method: a.method, paid_via: a.via, paid_at: t, failure_reason: null });
    const row = claimed ?? (await repo.getOnlinePaymentByRazorpayOrder(payment.razorpay_order_id)) ?? payment;
    // Only the browser knows nothing of the method; the webhook fills it in when it comes second.
    if (!claimed && !row.method && a.method) await repo.updateOnlinePaymentIf(row.id, ["paid"], { method: a.method });
    const order = await repo.getOrder(payment.dealer_order_id);
    if (!order) throw new DealerError("NOT_FOUND", "Order not found");
    if (order.payment_received_at && order.payment_reference === a.razorpayPaymentId) return { order, duplicate: false };
    if (!order.payment_received_at) {
      const updated = await repo.updateOrderIfUnpaid(order.id, { payment_received_at: t, payment_received_by: null, payment_method: "razorpay", payment_amount_paise: payment.amount_paise, payment_reference: a.razorpayPaymentId });
      if (updated) {
        await audit({ dealerId: order.dealer_id, actorType: a.actor.type, actorId: a.actor.id, event: "order.payment_received", entity: "order", entityId: order.id, newValue: { totalPaise: order.total_paise, amountPaise: payment.amount_paise, method: "razorpay", paymentId: a.razorpayPaymentId, via: a.via }, requestId: a.requestId });
        await notifyRealtime(`dealer-orders:${order.dealer_id}`, "order_updated", { orderId: order.id, orderNumber: updated.order_number, status: updated.status, cause: "payment_received" });
        await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
        return { order: updated, duplicate: false };
      }
    }
    // Another request (or an admin) marked it paid first. Whatever was paid for that reason, this payment is extra.
    const fresh = (await repo.getOrder(order.id)) ?? order;
    if (fresh.payment_reference === a.razorpayPaymentId) return { order: fresh, duplicate: false };
    const marked = row.status === "paid_duplicate" ? null : await repo.updateOnlinePaymentIf(row.id, ["paid"], { status: "paid_duplicate" });
    if (marked) {
      await audit({ dealerId: order.dealer_id, actorType: a.actor.type, actorId: a.actor.id, event: "order.payment_duplicate", entity: "order", entityId: order.id, newValue: { amountPaise: payment.amount_paise, paymentId: a.razorpayPaymentId, alreadyPaidBy: fresh.payment_method ?? "manual" }, requestId: a.requestId });
      await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
    }
    return { order: fresh, duplicate: true };
  }

  /** Maps order status + an admin's manual tracking entry + raw Odoo picking states onto the
   * dealer-visible ladder. A manual milestone (set via orders.trackingUpdate) always wins — it's a
   * human asserting a known fact, not the system guessing. Absent that, Odoo's "done" picking state
   * means goods left the warehouse, so it maps to "shipped", never "delivered" — this system never
   * invents a customer-confirmed delivery on its own (see ORDER_MILESTONES doc comment).
   * Odoo's "assigned" picking state only means stock was reserved for the transfer ("Ready" in
   * Odoo's own Inventory app) — it is not a human confirming the order was actually packed, so it
   * deliberately does NOT auto-advance to "packed" (that previously made every order look packed the
   * moment Odoo auto-reserved stock on confirm, before any warehouse action happened). "packed" is
   * reachable only via an admin's manual tracking entry. */
  function orderMilestone(order: OrderRow, deliveries: DeliveryInfo[]): OrderMilestone {
    if (order.status === "pending_sync") return "placed";
    if (order.status === "quotation") return "awaiting_confirmation";
    if (order.status === "cancelled") return "placed";
    if (order.tracking_milestone) return order.tracking_milestone;
    if (paymentLocked(order)) return "confirmed";
    if (deliveries.length === 0) return "confirmed";
    const states = deliveries.map((d) => d.state);
    if (states.every((s) => s === "done")) return "shipped";
    if (states.some((s) => s === "confirmed" || s === "waiting")) return "processing";
    return "confirmed";
  }

  /** The order's lifecycle timeline from the existing audit trail — no new table. `dealerSafe`
   * narrows to events/fields a dealer may see (see DEALER_SAFE_ORDER_EVENTS); an admin sees every
   * event, including internal sync-failure detail. */
  /** The person's own name, else the dealer's contact person when this login is theirs. */
  function dealerUserName(dealer: DealerRow, u: DealerUserRow): string | null {
    if (u.full_name) return u.full_name;
    const isContact = u.email.toLowerCase() === dealer.contact_email.toLowerCase() || (!!u.phone && !!dealer.contact_phone && normalizeMobile(dealer.contact_phone) === u.phone);
    return isContact ? dealer.contact_name || null : null;
  }

  async function renameUser(user: DealerUserRow, raw: string, actorType: "admin" | "dealer", actorId: string, requestId?: string) {
    const name = raw.trim();
    if (name.length < 2) throw new DealerError("VALIDATION", "Enter the person's full name");
    await repo.updateDealerUser(user.id, { full_name: name });
    await audit({ dealerId: user.dealer_id, actorType, actorId, event: "team.user_renamed", entity: "dealer_user", entityId: user.auth_user_id, oldValue: { name: user.full_name ?? null }, newValue: { name }, requestId });
    return { name };
  }

  /** Who did it, by name, keyed by account id. A failed lookup only costs the name. */
  async function peopleNames(dealer: DealerRow, ids: (string | null)[]): Promise<Record<string, string>> {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    const out: Record<string, string> = {};
    if (wanted.length === 0) return out;
    try {
      for (const u of await repo.listDealerUsers(dealer.id)) {
        if (!wanted.includes(u.auth_user_id)) continue;
        const email = isMobileLoginEmail(u.email) ? null : u.email;
        out[u.auth_user_id] = dealerUserName(dealer, u) || email || u.phone || "Dealer user";
      }
      const others = wanted.filter((id) => !out[id]);
      if (others.length) Object.assign(out, await repo.accountNames(others));
    } catch (err) {
      console.error("[dealer] name lookup failed", err);
    }
    return out;
  }

  /** Readable names for the ids an activity page mentions. Missing ones are left out. */
  async function activityLookups(rows: AuditRow[], allowedDealerIds: string[] | undefined) {
    const variantIds = new Set<number>();
    const collect = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(collect);
      if (!v || typeof v !== "object") return;
      const o = v as Record<string, unknown>;
      for (const id of [o.variantId, o.fromVariantId, ...(Array.isArray(o.variantIds) ? o.variantIds : [])]) if (Number.isInteger(id)) variantIds.add(id as number);
    };
    for (const r of rows) {
      collect(r.old_value);
      collect(r.new_value);
      if (r.entity === "product_access" && r.entity_id) variantIds.add(Number(r.entity_id));
    }
    const products: Record<string, string> = {};
    // Variant id -> product (template) id, which is what product pictures are filed under.
    const templates: Record<string, number> = {};
    const orders: Record<string, string> = {};
    const orderItems: Record<string, { variantId: number; templateId: number; name: string; quantity: number }[]> = {};
    const dealers: Record<string, string> = {};
    try {
      if (variantIds.size) {
        for (const [id, info] of await odoo.getVariantInfo([...variantIds])) {
          products[id] = info.name;
          templates[id] = info.templateId;
        }
      }
    } catch (err) {
      console.error("[dealer] activity product lookup failed", err);
    }
    const idsOf = (match: (r: AuditRow) => boolean) => [...new Set(rows.filter((r) => match(r) && r.entity_id).map((r) => r.entity_id as string))];
    for (const o of await Promise.all(idsOf((r) => r.entity === "order").map((id) => repo.getOrder(id)))) if (o) orders[o.id] = o.order_number;
    await Promise.all(
      idsOf((r) => r.event_type === "order.placed")
        .filter((id) => orders[id])
        .map(async (id) => {
          orderItems[id] = (await repo.listOrderItems(id)).map((i) => ({ variantId: i.odoo_variant_id, templateId: i.odoo_template_id, name: i.product_name, quantity: i.quantity }));
        })
    );
    const sources = idsOf((r) => r.event_type === "catalog.copied").filter((id) => !allowedDealerIds || allowedDealerIds.includes(id));
    for (const d of await Promise.all(sources.map((id) => repo.getDealer(id)))) if (d) dealers[d.id] = d.display_name;
    return { products, templates, orders, orderItems, dealers };
  }

  async function orderTimeline(orderId: string, dealerId: string, dealerSafe: boolean) {
    const { rows } = await repo.listAudit({ dealerId, offset: 0, limit: 100, entity: "order", entityId: orderId });
    const visible = dealerSafe ? rows.filter((r) => DEALER_SAFE_ORDER_EVENTS.has(r.event_type)) : rows;
    const events = visible.slice().sort((a, b) => a.id - b.id);
    // Dealers never see who at Delite did what.
    const dealer = dealerSafe ? null : await repo.getDealer(dealerId);
    const names = dealer ? await peopleNames(dealer, events.map((r) => r.actor_id)) : {};
    return events.map((r) => ({ at: r.created_at, event: r.event_type, by: r.actor_type, byName: r.actor_id ? names[r.actor_id] : undefined, newValue: r.new_value }));
  }

  function orderView(order: OrderRow) {
    return {
      id: order.id,
      orderNumber: order.order_number,
      status: order.status,
      odooOrderName: order.odoo_order_name,
      subtotalPaise: order.subtotal_paise,
      taxPaise: order.tax_paise,
      shippingPaise: order.shipping_paise,
      totalPaise: order.total_paise,
      shippingAddress: order.shipping_address,
      poReference: order.po_reference,
      notes: order.notes,
      rejectionReason: order.rejection_reason,
      tracking: order.tracking_carrier || order.tracking_ref || order.tracking_url || order.tracking_milestone || order.tracking_eta || order.tracking_note
        ? {
            carrier: order.tracking_carrier,
            ref: order.tracking_ref,
            url: order.tracking_url,
            milestone: order.tracking_milestone,
            eta: order.tracking_eta,
            note: order.tracking_note,
            updatedAt: order.tracking_updated_at,
          }
        : null,
      paymentReceivedAt: order.payment_received_at ?? null,
      payment: paymentView(order),
      paymentLocked: paymentLocked(order),
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      syncPending: order.status === "pending_sync",
    };
  }

  function itemView(item: OrderItemRow) {
    return {
      variantId: item.odoo_variant_id,
      templateId: item.odoo_template_id,
      sku: item.sku,
      name: item.product_name,
      quantity: item.quantity,
      unitPricePaise: item.unit_price_paise,
      taxBasis: item.tax_basis,
      subtotalPaise: item.subtotal_paise,
      taxPaise: item.tax_paise,
      totalPaise: item.line_total_paise,
      imageUrl: null,
      media: [],
    };
  }

  /** Fetch live Odoo photos only for order detail views; media failures never hide the order snapshot. */
  /** An order's lines, deliveries and history. `live: false` answers from the database alone, so the
   * screen can show at once; the live call adds what only Odoo knows (status, shipments, photos). */
  async function orderDetail(order: OrderRow, dealerId: string, dealerSafe: boolean, live: boolean) {
    // The two Odoo-backed halves run side by side; the history waits for any status change to be logged.
    const [state, items] = await Promise.all([
      (async () => {
        const refreshed = live ? await refreshOrderStatus(dealerId, order) : order;
        const [deliveries, timeline] = await Promise.all([live ? fetchDeliveries(refreshed) : Promise.resolve<DeliveryInfo[]>([]), orderTimeline(order.id, dealerId, dealerSafe)]);
        return { refreshed, deliveries, timeline };
      })(),
      repo.listOrderItems(order.id).then(async (rows) => (live ? orderItemsWithMedia(rows) : rows.map((row) => ({ ...itemView(row), imageUrl: null, media: [] })))),
    ]);
    return { ...state, items };
  }

  async function orderItemsWithMedia(items: OrderItemRow[]) {
    const templateIds = [...new Set(items.map((item) => item.odoo_template_id))];
    let products = new Map<number, OdooProductSummary>();
    if (templateIds.length) {
      try {
        const result = await odoo.searchProducts({ templateIds, offset: 0, limit: templateIds.length, detail: true });
        products = new Map(result.items.map((product) => [product.templateId, product]));
      } catch {
        // Images are optional and must not fail the order detail request.
      }
    }
    return items.map((item) => {
      const product = products.get(item.odoo_template_id);
      const media = product?.media ?? [];
      return { ...itemView(item), imageUrl: product?.imageUrl ?? media[0]?.url ?? null, media };
    });
  }

  async function revokeDealerSessions(dealerId: string): Promise<number> {
    const users = await repo.listDealerUsers(dealerId);
    const ids = users.map((u) => u.auth_user_id);
    if (ids.length === 0) return 0;
    await auth.revokeSessions(ids);
    const t = now().toISOString();
    for (const u of users) await repo.updateDealerUser(u.id, { sessions_revoked_before: t });
    return ids.length;
  }

  const MAX_OPEN_SUPPORT = 20;
  function oneOf<T extends string>(value: string, allowed: readonly T[], label: string): T {
    if (!(allowed as readonly string[]).includes(value)) throw new DealerError("VALIDATION", `${label} is not valid`);
    return value as T;
  }
  const supportView = (r: SupportRequestRow) => ({ id: r.id, number: `SUP-${String(r.request_number).padStart(5, "0")}`, category: r.category, priority: r.priority, subject: r.subject, description: r.description, orderNumber: r.order_number, contact: r.contact, status: r.status, reply: r.reply, createdAt: r.created_at, updatedAt: r.updated_at });
  const userContact = (u: DealerUserRow) => ({ email: isMobileLoginEmail(u.email) ? null : u.email, phone: u.phone ?? null });

  /** With an email: an emailed invite. With only a mobile number: a login with no password, which the
   * user sets through a one-time WhatsApp link. Delite never creates or sees a password. */
  async function addTeamUser(dealer: DealerRow, who: { name: string | null; email: string | null; phone: string | null }): Promise<{ user: DealerUserRow }> {
    const { name, email, phone } = who;
    const users = await repo.listDealerUsers(dealer.id);
    if (users.length >= MAX_TEAM) throw new DealerError("VALIDATION", `A dealer can have at most ${MAX_TEAM} users`);
    if (email && users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw new DealerError("CONFLICT", "That person already has access");
    if (phone && (await repo.getDealerUserByPhone(phone))) throw new DealerError("CONFLICT", "That mobile number already belongs to a dealer user");
    const meta = { dealerCode: dealer.dealer_code, displayName: dealer.display_name };
    const login = email ?? mobileLoginEmail(phone!);
    const account = email
      ? await auth.inviteDealerUser(email, { ...meta, portalSlug: dealer.portal_slug, portalSite: dealer.portal_site })
      : await auth.createMobileLogin(login, { ...meta, mobile: phone! });
    if (await repo.getDealerUserByAuthId(account.authUserId)) throw new DealerError("CONFLICT", "That email already belongs to a dealer account");
    const user = await repo.insertDealerUser({ dealer_id: dealer.id, auth_user_id: account.authUserId, email: login, ...(phone ? { phone } : {}), ...(name ? { full_name: name } : {}), role: "buyer", status: "invited", invited_at: now().toISOString(), last_login_at: null, sessions_revoked_before: null, notifications_seen_before: null });
    return { user };
  }

  const products = createProductRequests<AdminActor>({ repo, odoo, photos: deps.photos, notifier: deps.notifier, now, audit, notifyRealtime, mustDealer, inScope, scopeIds });
  const websiteProducts = createWebsiteProducts<AdminActor>({ repo, odoo, audit }, products.admin, (a, dealerId) => a.role !== "merchandising" && inScope(a, dealerId));

  // ------------------------------------------------------------------------------------------
  // ADMIN actions
  // ------------------------------------------------------------------------------------------

  const adminCaps: Record<string, Capability> = {
    "dealers.list": "dealers.view",
    "dealers.get": "dealers.view",
    "dealers.portalSites": "dealers.view",
    "dealers.create": "dealers.manage",
    "dealers.update": "dealers.manage",
    "dealers.branding": "dealers.manage",
    "dealers.setStatus": "dealers.manage",
    "dealers.bulkSuspend": "dealers.manage",
    "dealers.deliteMarkAll": "dealers.manage",
    "dealers.invite": "dealers.manage",
    "dealers.addUser": "dealers.manage",
    "dealers.setUserStatus": "dealers.manage",
    "dealers.setUserName": "dealers.manage",
    "dealers.editUser": "dealers.manage",
    "dealers.sendReset": "dealers.manage",
    "dealers.whatsappDraft": "dealers.manage",
    "dealers.revokeSessions": "dealers.manage",
    "offers.list": "dealers.view",
    "offers.save": "dealers.manage",
    "offers.delete": "dealers.manage",
    "catalog.searchMaster": "pricing.manage",
    "catalog.get": "dealers.view",
    "catalog.assign": "pricing.manage",
    "catalog.unassign": "pricing.manage",
    "catalog.updateAccess": "pricing.manage",
    "catalog.updateAccessMany": "pricing.manage",
    "prices.saveDraft": "pricing.manage",
    "prices.saveDrafts": "pricing.manage",
    "prices.discardDraft": "pricing.manage",
    "prices.removeTier": "pricing.manage",
    "prices.applyToVariants": "pricing.manage",
    "prices.publish": "pricing.manage",
    "prices.history": "dealers.view",
    "prices.revert": "pricing.manage",
    "prices.bulkAdjust": "pricing.manage",
    "prices.copyFrom": "pricing.manage",
    "prices.importPreview": "pricing.manage",
    "prices.importCommit": "pricing.manage",
    "preview.catalog": "dealers.view",
    "preview.read": "dealers.view",
    "orders.list": "orders.view",
    "orders.get": "orders.view",
    "orders.retrySync": "orders.manage",
    "orders.accept": "orders.manage",
    "orders.reject": "orders.manage",
    "orders.trackingUpdate": "orders.manage",
    "orders.setPayment": "orders.manage",
    "orders.reconcile": "orders.view",
    "orders.pendingCount": "orders.view",
    "support.list": "support.manage",
    "support.update": "support.manage",
    "support.openCount": "support.manage",
    // They put a product and its public price on the website, so owner and admin only.
    "products.options": "products.manage",
    "products.list": "products.manage",
    "products.openCount": "products.manage",
    "products.requestChanges": "products.manage",
    "products.reject": "products.manage",
    "products.approve": "products.manage",
    "products.openOrders": "products.manage",
    "products.history": "products.manage",
    "products.archive": "products.manage",
    "products.unarchive": "products.manage",
    "products.keep": "products.manage",
    "products.setVisible": "products.manage",
    "products.historyDelete": "products.manage",
    "products.historyRestore": "products.manage",
    "products.bin": "products.manage",
    "products.binDays": "products.manage",
    "website.products": "products.view",
    "website.product": "products.view",
    "website.allProducts": "products.view",
    "website.openOrders": "products.manage",
    "website.setVisible": "products.manage",
    "website.archive": "products.manage",
    "website.unarchive": "products.manage",
    "audit.list": "dealers.view",
    "security.summary": "dealers.view",
    "roles.listManagers": "roles.manage",
    "roles.setGrant": "roles.manage",
  };

  const admin: Record<string, AdminHandler> = {
    ...products.admin,
    ...websiteProducts,

    "dealers.list": async (a, p) => {
      const { page, pageSize, offset } = pageParams(p, 25, 100);
      const status = optStr(p, "status", 20) as DealerStatus | null;
      const sortBy = optStr(p, "sortBy", 20);
      const sortDir = optStr(p, "sortDir", 4);
      // "Awaiting confirmation" filter: same meaning as the sidebar badge (status = quotation).
      // Scoped to this admin's own dealers first, then narrowed to those with a pending order.
      let onlyIds = scopeIds(a);
      if (optBool(p, "awaitingOrder")) {
        const pending = await repo.dealerIdsWithPendingOrders(onlyIds);
        onlyIds = onlyIds ? onlyIds.filter((id) => pending.has(id)) : [...pending];
      }
      const { rows, total } = await repo.listDealers({
        search: optStr(p, "search", 100) ?? undefined,
        status: status ?? undefined,
        offset,
        limit: pageSize,
        sortBy: sortBy === "name" || sortBy === "status" || sortBy === "code" || sortBy === "created" || sortBy === "updated" ? sortBy : undefined,
        sortDir: sortDir === "asc" || sortDir === "desc" ? sortDir : undefined,
        onlyIds,
      });
      const ids = rows.map((r) => r.id);
      const [stats, brandings] = await Promise.all([repo.dealerStats(ids), repo.getBrandings(ids)]);
      const branding = new Map(brandings.map((b) => [b.dealer_id, b]));
      return {
        page,
        pageSize,
        total,
        rows: rows.map((r) => ({
          id: r.id,
          dealerCode: r.dealer_code,
          displayName: r.display_name,
          legalName: r.legal_name,
          status: r.status,
          logoPath: branding.get(r.id)?.logo_path ?? null,
          accentColor: branding.get(r.id)?.accent_color ?? null,
          ownerEmail: stats.get(r.id)?.ownerEmail ?? r.contact_email,
          assignedCount: stats.get(r.id)?.assignedCount ?? 0,
          lastOrderAt: stats.get(r.id)?.lastOrderAt ?? null,
          lastLoginAt: stats.get(r.id)?.lastLoginAt ?? null,
          pendingOrder: stats.get(r.id)?.pendingOrder ?? null,
          updatedAt: r.updated_at,
        })),
      };
    },

    "dealers.portalSites": async () => ({ connected: deps.connectedSites ?? [] }),

    "dealers.get": async (_a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      const [branding, users, access, rules, orderCounts, offers] = await Promise.all([
        repo.getBranding(dealer.id),
        repo.listDealerUsers(dealer.id),
        repo.listAccess(dealer.id),
        repo.listRules(dealer.id),
        repo.countOrdersByStatus(dealer.id),
        repo.listOffers(dealer.id),
      ]);
      const readiness = checkReadiness({ ownerEmail: dealer.contact_email, access, rules: rules.filter((r) => r.status === "active"), now: now() });
      return {
        dealer,
        terms: termsView(dealer),
        branding,
        users: users.map((u) => ({ id: u.id, name: dealerUserName(dealer, u), ...userContact(u), role: u.role, status: u.status, invitedAt: u.invited_at, lastLoginAt: u.last_login_at })),
        offers,
        stats: { assigned: access.length, draftPrices: rules.filter((r) => r.status === "draft").length, activePrices: rules.filter((r) => r.status === "active").length, orders: orderCounts },
        readiness,
        ready: readiness.length === 0,
      };
    },

    "dealers.create": async (a, p) => {
      if (a.scope && !a.scope.all) throw new DealerError("FORBIDDEN", "You can only manage the dealers you were granted");
      const displayName = reqStr(p, "displayName", 120, "Display name");
      const email = reqEmail(p, "contactEmail", "Sign-in email");
      const terms = parseTerms(p);
      const base: DealerRow["shipping_policy"] = terms.shipping_policy ?? "as_agreed";
      assertTermsConsistent({ shipping_policy: base, flat_shipping_paise: terms.flat_shipping_paise ?? 0 });
      const dealer = await repo.insertDealer({
        dealer_code: genDealerCode(displayName),
        legal_name: reqStr(p, "legalName", 200, "Legal business name"),
        display_name: displayName,
        contact_name: optStr(p, "contactName", 120),
        contact_email: email,
        contact_phone: optPhone(p, "contactPhone"),
        gstin: optGstin(p, "gstin"),
        billing_address: parseAddress(p.billingAddress, false, "Billing address"),
        shipping_address: parseAddress(p.shippingAddress, false, "Shipping address"),
        currency: "INR",
        status: "draft",
        linked_odoo_partner_id: null,
        purchase_method: terms.purchase_method ?? "request_order",
        shipping_policy: base,
        flat_shipping_paise: terms.flat_shipping_paise ?? 0,
        payment_terms: terms.payment_terms ?? null,
        credit_limit_paise: terms.credit_limit_paise ?? null,
        portal_slug: "portalSlug" in p ? parsePortalSlug(p.portalSlug) : null,
        ...("portalSite" in p ? { portal_site: reqPortalSite(p.portalSite) } : {}),
        // Only filled-in values are written, so creating a dealer never depends on these optional columns.
        ...Object.fromEntries(Object.entries(parseSupport(p)).filter(([, value]) => value !== null)),
        created_by: a.id,
      });
      await repo.upsertBranding(dealer.id, { accent_color: reqAccent(p, "accentColor") ?? "#10148F" });
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "dealer.created", entity: "dealer", entityId: dealer.id, newValue: { code: dealer.dealer_code, displayName }, requestId: a.requestId });
      return { dealer };
    },

    "dealers.update": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      const expected = optStr(p, "expectedUpdatedAt", 40);
      if (expected && expected !== dealer.updated_at) throw new DealerError("CONFLICT", "This dealer was changed by someone else — reload and try again");
      const patch: Partial<DealerRow> = {};
      if ("legalName" in p) patch.legal_name = reqStr(p, "legalName", 200, "Legal business name");
      if ("displayName" in p) patch.display_name = reqStr(p, "displayName", 120, "Display name");
      if ("contactName" in p) patch.contact_name = optStr(p, "contactName", 120);
      if ("contactEmail" in p) patch.contact_email = reqEmail(p, "contactEmail", "Sign-in email");
      if ("contactPhone" in p) patch.contact_phone = optPhone(p, "contactPhone");
      if ("gstin" in p) patch.gstin = optGstin(p, "gstin");
      if ("billingAddress" in p) patch.billing_address = parseAddress(p.billingAddress, false, "Billing address");
      if ("shippingAddress" in p) patch.shipping_address = parseAddress(p.shippingAddress, false, "Shipping address");
      Object.assign(patch, parseTerms(p), parseSupport(p));
      if ("portalSite" in p) patch.portal_site = reqPortalSite(p.portalSite);
      if ("portalSlug" in p) {
        patch.portal_slug = parsePortalSlug(p.portalSlug);
        if (patch.portal_slug && patch.portal_slug !== dealer.portal_slug) {
          const taken = await repo.getDealerBySlug(patch.portal_slug);
          if (taken && taken.id !== dealer.id) throw new DealerError("CONFLICT", "That portal address is already taken");
        }
      }
      assertTermsConsistent({ shipping_policy: patch.shipping_policy ?? dealer.shipping_policy, flat_shipping_paise: patch.flat_shipping_paise ?? dealer.flat_shipping_paise });
      const updated = await repo.updateDealer(dealer.id, patch);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "dealer.updated", entity: "dealer", entityId: dealer.id, oldValue: pick(dealer, Object.keys(patch)), newValue: pick(updated, Object.keys(patch)), requestId: a.requestId });
      return { dealer: updated, terms: termsView(updated) };
    },

    "dealers.branding": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      const before = await repo.getBranding(dealer.id);
      const patch: Record<string, unknown> = {};
      const logo = optMediaPath(p, "logoPath");
      if (logo !== undefined) patch.logo_path = logo;
      const cover = optMediaPath(p, "coverPath");
      if (cover !== undefined) patch.cover_path = cover;
      const accent = reqAccent(p, "accentColor");
      if (accent) patch.accent_color = accent;
      if ("tagline" in p) patch.tagline = optStr(p, "tagline", 140, "Tagline");
      if ("welcomeText" in p) patch.welcome_text = optStr(p, "welcomeText", 400, "Welcome message");
      const showPublic = optBool(p, "showPublicPrice");
      if (showPublic !== undefined) patch.show_public_price = showPublic;
      const mark = optStr(p, "deliteMark", 10);
      if (mark) patch.delite_mark = reqDeliteMark(mark);
      const branding = await repo.upsertBranding(dealer.id, patch);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "branding.updated", entity: "branding", entityId: dealer.id, oldValue: before ? pick(before, Object.keys(patch)) : null, newValue: patch, requestId: a.requestId });
      return { branding };
    },

    "dealers.setStatus": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      const to = reqStr(p, "status", 20) as DealerStatus;
      if (!(to in ALLOWED_TRANSITIONS)) throw new DealerError("VALIDATION", "Unknown status");
      if (to === "invited") throw new DealerError("VALIDATION", "Use “Activate & send invite” to invite a dealer");
      let target: DealerStatus = to;
      const unarchive = dealer.status === "archived" && to === "active";
      if (unarchive) {
        // Back to where its logins left it: signed in before, only invited, or never set up.
        const users = await repo.listDealerUsers(dealer.id);
        target = users.some((u) => u.status === "active") ? "active" : users.length > 0 ? "invited" : "draft";
      } else if (dealer.status === "suspended" && to === "active") {
        // Re-activating never skips onboarding: a dealer who never signed in goes back to "invited".
        const users = await repo.listDealerUsers(dealer.id);
        target = users.some((u) => u.status === "active") ? "active" : "invited";
      } else assertTransition(dealer.status, to);
      const updated = await repo.updateDealer(dealer.id, { status: target });
      // Suspension/archival also ends every live session, so reactivation always needs a fresh sign-in.
      if (target === "suspended" || target === "archived") await revokeDealerSessions(dealer.id);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: `dealer.${unarchive ? "unarchived" : target === "suspended" ? "suspended" : target === "archived" ? "archived" : "reactivated"}`, entity: "dealer", entityId: dealer.id, oldValue: { status: dealer.status }, newValue: { status: target }, requestId: a.requestId });
      return { dealer: updated };
    },

    // One Delite Auto logo placement for every dealer this admin may manage.
    "dealers.deliteMarkAll": async (a, p) => {
      const mark = reqDeliteMark(optStr(p, "deliteMark", 10));
      const { rows } = await repo.listDealers({ offset: 0, limit: 1000, onlyIds: scopeIds(a) });
      for (const d of rows) {
        await repo.upsertBranding(d.id, { delite_mark: mark });
        await audit({ dealerId: d.id, actorType: "admin", actorId: a.id, event: "branding.updated", entity: "branding", entityId: d.id, oldValue: null, newValue: { delite_mark: mark }, requestId: a.requestId });
      }
      return { updated: rows.length };
    },
    "dealers.bulkSuspend": async (a, p) => {
      if (optBool(p, "confirm") !== true) throw new DealerError("VALIDATION", "Bulk suspend must be explicitly confirmed");
      const ids = Array.isArray(p.ids) ? p.ids.map(String).slice(0, 100) : [];
      if (ids.length === 0) throw new DealerError("VALIDATION", "Select at least one dealer");
      let suspended = 0;
      const skipped: string[] = [];
      for (const id of ids) {
        const dealer = await repo.getDealer(id);
        if (!dealer || !inScope(a, id) || !ALLOWED_TRANSITIONS[dealer.status].includes("suspended")) {
          skipped.push(id);
          continue;
        }
        await repo.updateDealer(id, { status: "suspended" });
        await revokeDealerSessions(id);
        await audit({ dealerId: id, actorType: "admin", actorId: a.id, event: "dealer.suspended", entity: "dealer", entityId: id, oldValue: { status: dealer.status }, newValue: { status: "suspended", bulk: true }, requestId: a.requestId });
        suspended++;
      }
      return { suspended, skipped };
    },

    "dealers.invite": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      if (dealer.status !== "draft" && dealer.status !== "invited" && dealer.status !== "suspended") {
        throw new DealerError("CONFLICT", dealer.status === "active" ? "This dealer is already active — use password reset instead" : `A ${dealer.status} dealer cannot be invited`);
      }
      if (dealer.status === "suspended") throw new DealerError("CONFLICT", "Reactivate the dealer before sending an invite");
      const [access, rules] = await Promise.all([repo.listAccess(dealer.id), repo.listRules(dealer.id, { statuses: ["active"] })]);
      const issues = checkReadiness({ ownerEmail: dealer.contact_email, access, rules, now: now() });
      if (issues.length > 0) throw new DealerError("NOT_READY", "This dealer isn't ready to activate yet", { issues });

      // "whatsapp": create the owner's login WITHOUT emailing anything; the admin then sends the one-time
      // link from WhatsApp (dealers.whatsappDraft). The dealer still sets their own password.
      if (optStr(p, "channel", 10, "Channel") === "whatsapp") {
        const phone = normalizeMobile(dealer.contact_phone ?? "");
        if (!phone) throw new DealerError("VALIDATION", "Add a valid mobile number to this dealer (Overview tab) before inviting on WhatsApp");
        const users = await repo.listDealerUsers(dealer.id);
        let owner = users.find((u) => u.email.toLowerCase() === dealer.contact_email.toLowerCase());
        if (!owner) {
          if (await repo.getDealerUserByEmail(dealer.contact_email)) throw new DealerError("CONFLICT", "That email already belongs to another dealer account");
          const taken = await repo.getDealerUserByPhone(phone);
          if (taken) throw new DealerError("CONFLICT", "That mobile number already belongs to a dealer user");
          let account: { authUserId: string };
          try {
            account = await auth.createMobileLogin(dealer.contact_email, { dealerCode: dealer.dealer_code, displayName: dealer.display_name, mobile: phone });
          } catch (e) {
            if (e instanceof DealerError && e.code === "CONFLICT") throw new DealerError("CONFLICT", "That email already has an account, so a WhatsApp link can't be prepared for it. Use the email invite, which sets that account up.");
            throw e;
          }
          if (await repo.getDealerUserByAuthId(account.authUserId)) throw new DealerError("CONFLICT", "That email already belongs to a dealer account");
          owner = await repo.insertDealerUser({ dealer_id: dealer.id, auth_user_id: account.authUserId, email: dealer.contact_email, phone, role: "owner", status: "invited", invited_at: now().toISOString(), last_login_at: null, sessions_revoked_before: null, notifications_seen_before: null });
        }
        const updatedW = dealer.status === "draft" ? await repo.updateDealer(dealer.id, { status: "invited" }) : dealer;
        await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "invite.prepared", entity: "dealer_user", entityId: owner.auth_user_id, newValue: { email: dealer.contact_email, phone, delivery: "whatsapp" }, requestId: a.requestId });
        return { dealer: updatedW, existingAccount: false, userId: owner.id };
      }

      const invited = await auth.inviteDealerUser(dealer.contact_email, { dealerCode: dealer.dealer_code, displayName: dealer.display_name, portalSlug: dealer.portal_slug, portalSite: dealer.portal_site });
      const existingMapping = await repo.getDealerUserByAuthId(invited.authUserId);
      if (existingMapping && existingMapping.dealer_id !== dealer.id) throw new DealerError("CONFLICT", "That email already belongs to another dealer account");
      if (!existingMapping) {
        await repo.insertDealerUser({ dealer_id: dealer.id, auth_user_id: invited.authUserId, email: dealer.contact_email, role: "owner", status: "invited", invited_at: now().toISOString(), last_login_at: null, sessions_revoked_before: null, notifications_seen_before: null });
      }
      const updated = dealer.status === "draft" ? await repo.updateDealer(dealer.id, { status: "invited" }) : dealer;
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "invite.sent", entity: "dealer_user", entityId: invited.authUserId, newValue: { email: dealer.contact_email, existingAccount: invited.existing }, requestId: a.requestId });
      return { dealer: updated, existingAccount: invited.existing };
    },

    "dealers.addUser": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      if (dealer.status !== "invited" && dealer.status !== "active") throw new DealerError("CONFLICT", "Send the dealer's invite first — users can be added once the dealer is invited or active");
      const email = optStr(p, "email", 200, "Email") ? reqEmail(p, "email") : null;
      if (email && isMobileLoginEmail(email)) throw new DealerError("VALIDATION", "Enter a real email address");
      const rawPhone = optStr(p, "phone", 24, "Mobile number");
      const phone = rawPhone ? normalizeMobile(rawPhone) : null;
      if (rawPhone && !phone) throw new DealerError("VALIDATION", "Enter a valid mobile number, for example 98765 43210");
      if (!email && !phone) throw new DealerError("VALIDATION", "Enter an email or a mobile number");
      const name = optStr(p, "name", 120, "Name")?.trim() || null;
      const { user } = await addTeamUser(dealer, { name, email, phone });
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "team.user_added", entity: "dealer_user", entityId: user.auth_user_id, newValue: { ...(name ? { name } : {}), email, phone }, requestId: a.requestId });
      return { user: { id: user.id, ...userContact(user), status: user.status } };
    },

    "dealers.setUserName": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      assertNotArchived(dealer);
      const userId = reqUuid(p, "userId", "User");
      const user = (await repo.listDealerUsers(dealer.id)).find((u) => u.id === userId);
      if (!user) throw new DealerError("NOT_FOUND", "User not found");
      return renameUser(user, reqStr(p, "name", 120, "Name"), "admin", a.id, a.requestId);
    },

    "dealers.setUserStatus": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      assertNotArchived(dealer);
      const userId = reqUuid(p, "userId", "User");
      const to = reqStr(p, "status", 10);
      if (to !== "disabled" && to !== "active") throw new DealerError("VALIDATION", "Status must be disabled or active");
      const users = await repo.listDealerUsers(dealer.id);
      const user = users.find((u) => u.id === userId);
      if (!user) throw new DealerError("NOT_FOUND", "User not found");
      if (to === "disabled" && !users.some((u) => u.id !== user.id && u.status !== "disabled")) throw new DealerError("CONFLICT", "You can't disable a dealer's only user. Suspend the dealer instead.");
      const updated = await repo.updateDealerUser(user.id, { status: to === "disabled" ? "disabled" : user.last_login_at ? "active" : "invited" });
      if (to === "disabled") {
        await auth.revokeSessions([user.auth_user_id]);
        await repo.updateDealerUser(user.id, { sessions_revoked_before: now().toISOString() });
      }
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: to === "disabled" ? "team.user_disabled" : "team.user_enabled", entity: "dealer_user", entityId: user.auth_user_id, requestId: a.requestId });
      return { user: { id: updated.id, status: updated.status } };
    },

    "dealers.editUser": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      if (dealer.status !== "active" && dealer.status !== "invited") throw new DealerError("CONFLICT", "Reactivate this dealer before editing its users");
      const users = await repo.listDealerUsers(dealer.id);
      const user = users.find((u) => u.id === reqUuid(p, "userId", "User"));
      if (!user) throw new DealerError("NOT_FOUND", "User not found");
      if (user.status === "disabled") throw new DealerError("CONFLICT", "Enable this user before editing their sign-in details");

      const emailRaw = optStr(p, "email", 200, "Email");
      const email = emailRaw ? reqEmail(p, "email") : null;
      if (email && isMobileLoginEmail(email)) throw new DealerError("VALIDATION", "Enter a real email address");
      const phoneRaw = optStr(p, "phone", 24, "Mobile number");
      const phone = phoneRaw ? normalizeMobile(phoneRaw) : null;
      if (phoneRaw && !phone) throw new DealerError("VALIDATION", "Enter a valid mobile number, for example 98765 43210");
      if (!email && !phone) throw new DealerError("VALIDATION", "Enter an email address or mobile number");
      if (user.role === "owner" && !email) throw new DealerError("VALIDATION", "The dealer owner must keep an email address");

      const loginEmail = email ?? mobileLoginEmail(phone!);
      const emailOwner = await repo.getDealerUserByEmail(loginEmail);
      if (emailOwner && emailOwner.id !== user.id) throw new DealerError("CONFLICT", "That email already belongs to another dealer user");
      const phoneOwner = phone ? await repo.getDealerUserByPhone(phone) : null;
      if (phoneOwner && phoneOwner.id !== user.id) throw new DealerError("CONFLICT", "That mobile number already belongs to another dealer user");

      const priorLoginEmail = user.email;
      const priorPhone = user.phone ?? null;
      await auth.updateDealerIdentity(user.auth_user_id, loginEmail, phone);
      let updated: DealerUserRow;
      try {
        updated = await repo.updateDealerUser(user.id, { email: loginEmail, phone });
        if (user.role === "owner") await repo.updateDealer(dealer.id, { contact_email: email!, contact_phone: phone });
      } catch (error) {
        try {
          await auth.updateDealerIdentity(user.auth_user_id, priorLoginEmail, priorPhone);
          await repo.updateDealerUser(user.id, { email: priorLoginEmail, phone: priorPhone });
        } catch (rollbackError) {
          console.error("[dealer-admin] identity rollback failed after a database update error:", rollbackError);
        }
        throw error;
      }

      let sessionsRevoked = false;
      try {
        await auth.revokeSessions([user.auth_user_id]);
        await repo.updateDealerUser(user.id, { sessions_revoked_before: now().toISOString() });
        sessionsRevoked = true;
      } catch {
        sessionsRevoked = false;
      }
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "team.user_updated", entity: "dealer_user", entityId: user.auth_user_id, oldValue: { email: isMobileLoginEmail(user.email) ? null : user.email, phone: priorPhone }, newValue: { email: email ?? null, phone }, requestId: a.requestId });
      return { user: { id: updated.id, ...userContact({ ...updated, email: loginEmail, phone }), status: updated.status }, sessionsRevoked };
    },

    "dealers.sendReset": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      assertNotArchived(dealer);
      const user = (await repo.listDealerUsers(dealer.id)).find((u) => u.id === reqUuid(p, "userId", "User"));
      if (!user) throw new DealerError("NOT_FOUND", "User not found");
      if (user.status === "disabled") throw new DealerError("CONFLICT", "Enable this user before sending a reset");
      if (isMobileLoginEmail(user.email)) throw new DealerError("VALIDATION", "This user has no email. Send them a WhatsApp link instead.");
      await auth.sendPasswordReset(user.email, dealer.portal_slug, dealer.portal_site);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "auth.reset_sent", entity: "dealer_user", entityId: user.auth_user_id, newValue: { email: user.email }, requestId: a.requestId });
      return { sent: true };
    },

    "dealers.whatsappDraft": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      if (dealer.status !== "active" && dealer.status !== "invited") throw new DealerError("CONFLICT", "Re-enable this dealer before sharing an access link");
      const userId = reqUuid(p, "userId", "User");
      const users = await repo.listDealerUsers(dealer.id);
      const user = users.find((u) => u.id === userId);
      if (!user) throw new DealerError("NOT_FOUND", "User not found");
      const purpose = reqStr(p, "purpose", 10, "Link purpose");
      if (purpose !== "invite" && purpose !== "reset") throw new DealerError("VALIDATION", "Link purpose must be invite or reset");
      if ((purpose === "invite" && user.status !== "invited") || (purpose === "reset" && user.status !== "active")) throw new DealerError("CONFLICT", purpose === "invite" ? "Invitation links are only available for invited users" : "Password reset links are only available for active users");
      const contactPhone = normalizeMobile(dealer.contact_phone ?? "");
      const phone = normalizeMobile(user.phone ?? (user.role === "owner" ? dealer.contact_phone ?? "" : ""));
      if (!phone) throw new DealerError("VALIDATION", "Add a valid mobile number to this user before sharing an invitation");
      // The owner may borrow the dealer's contact number, but not once another login signs in with it:
      // the link would reset a different account from the one that number opens.
      if (users.some((u) => u.id !== user.id && normalizeMobile(u.phone ?? "") === phone)) throw new DealerError("CONFLICT", "That mobile number signs in to another login of this dealer. Send the link from that login's card.");
      const link = await auth.createAccessLink(user.auth_user_id, dealer.portal_slug, dealer.portal_site);
      const contactName = user.full_name?.trim() || (phone === contactPhone ? dealer.contact_name?.trim() : null) || "there";
      // This action prepares a WhatsApp draft only. The admin reviews it and presses Send in WhatsApp.
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "auth.whatsapp_link_created", entity: "dealer_user", entityId: user.auth_user_id, newValue: { phone, linkType: purpose === "invite" ? "one_time_password_setup" : "one_time_password_reset", delivery: "manual" }, requestId: a.requestId });
      const intro = purpose === "invite" ? `Your dealer portal access for ${dealer.display_name} is ready. Open this link to set your password:` : `Open this link to set a new password for your ${dealer.display_name} dealer portal:`;
      return { sent: false, phone, purpose, message: `Hello ${contactName}, greetings from Delite Auto!\n\n${intro}\n${link.url}\n\nThe link works once. Please do not forward it.` };
    },

    "dealers.revokeSessions": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "id"));
      assertNotArchived(dealer);
      const count = await revokeDealerSessions(dealer.id);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "auth.sessions_revoked", entity: "dealer", entityId: dealer.id, newValue: { users: count }, requestId: a.requestId });
      return { revoked: count };
    },

    "offers.list": async (_a, p) => ({ offers: await repo.listOffers((await mustDealer(reqUuid(p, "dealerId"))).id) }),

    "offers.save": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const startsAt = optStr(p, "startsAt", 40);
      const endsAt = optStr(p, "endsAt", 40);
      if ((startsAt && Number.isNaN(Date.parse(startsAt))) || (endsAt && Number.isNaN(Date.parse(endsAt)))) throw new DealerError("VALIDATION", "Offer dates are not valid");
      if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) throw new DealerError("VALIDATION", "Offer end must be after its start");
      const offer = await repo.insertOffer({ dealer_id: dealer.id, title: reqStr(p, "title", 120, "Title"), body: optStr(p, "body", 600, "Details"), starts_at: startsAt ? new Date(startsAt).toISOString() : null, ends_at: endsAt ? new Date(endsAt).toISOString() : null, is_active: optBool(p, "isActive") ?? true, created_by: a.id });
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "offer.created", entity: "offer", entityId: offer.id, newValue: { title: offer.title }, requestId: a.requestId });
      return { offer };
    },

    "offers.delete": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const id = reqUuid(p, "offerId", "Offer");
      await repo.deleteOffer(dealer.id, id);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "offer.deleted", entity: "offer", entityId: id, requestId: a.requestId });
      return { ok: true };
    },

    "catalog.searchMaster": async (_a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const { page, pageSize, offset } = pageParams(p, 20, 50);
      const access = await repo.listAccess(dealer.id);
      const assigned = new Set(access.map((x) => x.odoo_variant_id));
      // "Unassigned" view (spec §5.4 filter): products with no variant assigned to this dealer yet.
      const exclude = optBool(p, "unassignedOnly") ? [...new Set(access.map((x) => x.odoo_template_id))] : undefined;
      const res = await wrapOdoo(() => odoo.searchProducts({ text: optStr(p, "q", 100) ?? undefined, excludeTemplateIds: exclude, offset, limit: pageSize }));
      return {
        page,
        pageSize,
        total: res.total,
        totalPages: Math.max(1, Math.ceil(res.total / pageSize)),
        items: res.items.map((prod) => ({
          templateId: prod.templateId,
          name: prod.name,
          sku: prod.sku,
          imageUrl: prod.imageUrl,
          variants: prod.variants.map((v) => ({ variantId: v.variantId, sku: v.sku, name: v.name, attributes: v.attributes, publicPricePaise: v.publicPricePaise, purchasable: v.purchasable, assigned: assigned.has(v.variantId) })),
        })),
      };
    },

    "catalog.get": async (_a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const { page, pageSize, offset } = pageParams(p, 50, 200);
      const filter = optStr(p, "filter", 20) ?? "all";
      const q = optStr(p, "q", 100);
      const [access, rules] = await Promise.all([repo.listAccess(dealer.id), repo.listRules(dealer.id)]);
      const t = now();
      const rows = access
        .filter((a) => matchesSearch([a.product_name, a.sku], q))
        .map((a) => {
          const active = resolveActiveRule(rules, a.odoo_variant_id, t, a.minimum_quantity);
          const drafts = rules.filter((r) => r.status === "draft" && r.odoo_variant_id === a.odoo_variant_id).sort((x, y) => (x.min_quantity ?? 1) - (y.min_quantity ?? 1));
          const draft = drafts.find((d) => (d.min_quantity ?? 1) === (active?.min_quantity ?? 1)) ?? drafts[0] ?? null;
          const expiring = !!active && !!active.ends_at && Date.parse(active.ends_at) - t.getTime() < EXPIRING_SOON_MS;
          const state = !active ? (draft ? "draft_only" : "missing_price") : expiring ? "expiring" : draft ? "draft_pending" : "ok";
          const tiers = [...activeTiers(rules, a.odoo_variant_id, t), ...drafts].map((r) => priceView(r)!).filter((r) => r.minQty > 1 || r.status === "draft" || activeTiers(rules, a.odoo_variant_id, t).length > 1);
          return {
            variantId: a.odoo_variant_id,
            templateId: a.odoo_template_id,
            sku: a.sku,
            name: a.product_name,
            isVisible: a.is_visible,
            isOrderable: a.is_orderable,
            minQty: a.minimum_quantity,
            qtyMultiple: a.quantity_multiple,
            featuredRank: a.featured_rank,
            activePrice: priceView(active),
            draftPrice: priceView(draft),
            tiers,
            state,
          };
        })
        .filter((r) => filter === "all" || filter === "assigned" || (filter === "missing_price" && (r.state === "missing_price" || r.state === "draft_only")) || (filter === "expiring" && r.state === "expiring") || (filter === "drafts" && (!!r.draftPrice || r.tiers.some((x) => x.status === "draft"))))
        .sort((x, y) => x.name.localeCompare(y.name));
      const slice = rows.slice(offset, offset + pageSize);
      // Public reference price is live Odoo data — fetched for the visible page only, best-effort.
      let infos = new Map<number, OdooVariantInfo>();
      try {
        // `live: false` returns the grid straight from the database; the screen asks for Odoo data separately.
        infos = slice.length && optBool(p, "live") !== false ? await odoo.getVariantInfo(slice.map((r) => r.variantId)) : infos;
      } catch {
        /* admin grid stays usable when Odoo is slow */
      }
      return {
        page,
        pageSize,
        total: rows.length,
        totalPages: Math.max(1, Math.ceil(rows.length / pageSize)),
        rows: slice.map((r) => ({ ...r, publicPricePaise: infos.get(r.variantId)?.publicPricePaise ?? null, availableInOdoo: infos.has(r.variantId) ? infos.get(r.variantId)!.purchasable : null })),
      };
    },

    "catalog.assign": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantIds = intArray(p, "variantIds", 200, "Products");
      const infos = await variantInfoOrThrow(variantIds);
      const missing = variantIds.filter((id) => !infos.has(id));
      if (missing.length) throw new DealerError("VALIDATION", `${missing.length} selected product${missing.length === 1 ? " is" : "s are"} not in the Odoo catalogue`, { variantIds: missing });
      const existing = new Set((await repo.listAccess(dealer.id)).map((x) => x.odoo_variant_id));
      const fresh = variantIds.filter((id) => !existing.has(id));
      if (fresh.length === 0) return { assigned: 0 };
      await repo.upsertAccess(
        fresh.map((id) => {
          const info = infos.get(id)!;
          return { dealer_id: dealer.id, odoo_template_id: info.templateId, odoo_variant_id: id, sku: info.sku, product_name: info.name, is_visible: true, is_orderable: true, minimum_quantity: 1, quantity_multiple: 1, featured_rank: null, updated_by: a.id };
        })
      );
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "access.assigned", entity: "product_access", newValue: { variantIds: fresh }, requestId: a.requestId });
      return { assigned: fresh.length };
    },

    "catalog.unassign": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantIds = intArray(p, "variantIds", 500, "Products");
      const before = (await repo.listAccess(dealer.id)).filter((x) => variantIds.includes(x.odoo_variant_id));
      await repo.deleteAccess(dealer.id, variantIds);
      await repo.deleteDraftRules(dealer.id, (await repo.listRules(dealer.id, { statuses: ["draft"], variantIds })).map((r) => r.id));
      // Cart lines for a variant that is no longer assigned are dropped immediately (fail closed).
      for (const id of variantIds) await repo.deleteCartItem(dealer.id, id);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "access.unassigned", entity: "product_access", oldValue: before.map(snapshotAccess), requestId: a.requestId });
      return { removed: before.length };
    },

    "catalog.updateAccess": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantId = reqInt(p, "variantId");
      const row = (await repo.listAccess(dealer.id)).find((x) => x.odoo_variant_id === variantId);
      if (!row) throw new DealerError("NOT_FOUND", "That product isn't assigned to this dealer");
      const next = {
        ...row,
        is_visible: optBool(p, "isVisible") ?? row.is_visible,
        is_orderable: optBool(p, "isOrderable") ?? row.is_orderable,
        minimum_quantity: optInt(p, "minQty", 1, 100_000) ?? row.minimum_quantity,
        quantity_multiple: optInt(p, "qtyMultiple", 1, 100_000) ?? row.quantity_multiple,
        featured_rank: "featuredRank" in p ? optInt(p, "featuredRank", 1, 1000) : row.featured_rank,
        updated_by: a.id,
      };
      const { id: _id, updated_at: _u, ...rest } = next;
      await repo.upsertAccess([rest]);
      if (!next.is_visible) await repo.deleteCartItem(dealer.id, variantId);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "access.updated", entity: "product_access", entityId: String(variantId), oldValue: snapshotAccess(row), newValue: snapshotAccess(next), requestId: a.requestId });
      return { ok: true };
    },

    // The same MOQ and/or visibility for many products: one read, one write, one activity entry.
    "catalog.updateAccessMany": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantIds = intArray(p, "variantIds", 2000, "Products");
      const minQty = optInt(p, "minQty", 1, 100_000, "MOQ");
      const isVisible = optBool(p, "isVisible");
      if (minQty === null && isVisible === undefined) throw new DealerError("VALIDATION", "Choose an MOQ or visibility to apply");
      const wanted = new Set(variantIds);
      const rows = (await repo.listAccess(dealer.id)).filter((x) => wanted.has(x.odoo_variant_id));
      const changed = rows.filter((x) => (minQty !== null && x.minimum_quantity !== minQty) || (isVisible !== undefined && x.is_visible !== isVisible));
      const next = changed.map((x) => ({ ...x, minimum_quantity: minQty ?? x.minimum_quantity, is_visible: isVisible ?? x.is_visible, updated_by: a.id }));
      for (let i = 0; i < next.length; i += 500) {
        await repo.upsertAccess(next.slice(i, i + 500).map(({ id: _id, updated_at: _u, ...rest }) => rest));
      }
      // A hidden product leaves open carts, as when a single row is hidden.
      if (isVisible === false) await repo.deleteCartItems(dealer.id, next.map((x) => x.odoo_variant_id));
      if (next.length > 0) await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "access.updated", entity: "product_access", oldValue: changed.map(snapshotAccess), newValue: next.map(snapshotAccess), requestId: a.requestId });
      return { updated: next.length, unchanged: rows.length - next.length, notAssigned: variantIds.length - rows.length };
    },

    "prices.saveDraft": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantId = reqInt(p, "variantId");
      const input = {
        pricePaise: reqInt(p, "pricePaise", 1, 1_000_000_000_000, "Price"),
        taxBasis: reqStr(p, "taxBasis", 12) as "exclusive" | "inclusive",
        startsAt: optStr(p, "startsAt", 40),
        endsAt: optStr(p, "endsAt", 40),
        note: optStr(p, "note", 500),
        minQuantity: optInt(p, "minQuantity", 1, 100_000, "Tier quantity") ?? 1,
      };
      validatePriceInput(input);
      return saveDraft(dealer.id, variantId, input, a);
    },

    // Many base prices in one request (bulk pricing): one call per product would hit the rate limit.
    "prices.saveDrafts": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const items = Array.isArray(p.items) ? p.items : [];
      if (items.length === 0 || items.length > 500) throw new DealerError("VALIDATION", "Send between 1 and 500 prices at a time");
      const assigned = new Set((await repo.listAccess(dealer.id)).map((x) => x.odoo_variant_id));
      // Check every row first, so a bad one saves nothing.
      const parsed = items.map((raw) => {
        const item = asPayload(raw);
        const variantId = reqInt(item, "variantId");
        if (!assigned.has(variantId)) throw new DealerError("VALIDATION", "Assign this product to the dealer before setting a price");
        const input = {
          pricePaise: reqInt(item, "pricePaise", 1, 1_000_000_000_000, "Price"),
          taxBasis: reqStr(item, "taxBasis", 12) as "exclusive" | "inclusive",
          startsAt: optStr(item, "startsAt", 40),
          endsAt: optStr(item, "endsAt", 40),
          minQuantity: 1,
        };
        validatePriceInput(input);
        return { variantId, input };
      });
      return { drafted: await saveDraftsTogether(dealer.id, parsed, a, { audit: true }) };
    },

    "prices.discardDraft": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantIds = intArray(p, "variantIds", 500, "Products");
      const drafts = await repo.listRules(dealer.id, { statuses: ["draft"], variantIds });
      await repo.deleteDraftRules(dealer.id, drafts.map((d) => d.id));
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "price.draft_discarded", entity: "price_rule", oldValue: drafts.map((d) => ({ variantId: d.odoo_variant_id, pricePaise: d.unit_price_paise })), requestId: a.requestId });
      return { discarded: drafts.length };
    },

    "prices.removeTier": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const ruleId = reqUuid(p, "ruleId", "Price");
      const rule = (await repo.listRules(dealer.id)).find((r) => r.id === ruleId);
      if (!rule) throw new DealerError("NOT_FOUND", "That price doesn't exist");
      if (rule.status === "draft") await repo.deleteDraftRules(dealer.id, [rule.id]);
      else if (rule.status === "active") await repo.applyPricePlan(dealer.id, { at: now().toISOString(), expireIds: [rule.id], activate: [] });
      else throw new DealerError("CONFLICT", "That price has already ended");
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "price.tier_removed", entity: "price_rule", entityId: rule.id, oldValue: { variantId: rule.odoo_variant_id, minQty: rule.min_quantity, pricePaise: rule.unit_price_paise, status: rule.status }, requestId: a.requestId });
      return { ok: true };
    },

    "prices.applyToVariants": async (a, p) => {
      // Spec §7 "product-level price covering variants": copy one variant's price to every other
      // assigned variant of the same product, as drafts (so it stays reviewable and audited).
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantId = reqInt(p, "variantId");
      const tier = optInt(p, "minQuantity", 1, 100_000) ?? 1;
      const [access, rules] = await Promise.all([repo.listAccess(dealer.id), repo.listRules(dealer.id)]);
      const source = access.find((x) => x.odoo_variant_id === variantId);
      if (!source) throw new DealerError("NOT_FOUND", "That product isn't assigned to this dealer");
      const rule = rules.find((r) => r.status === "draft" && r.odoo_variant_id === variantId && r.min_quantity === tier) ?? activeTiers(rules, variantId, now()).find((r) => r.min_quantity === tier);
      if (!rule) throw new DealerError("VALIDATION", "Set a price on this variant first");
      const siblings = access.filter((x) => x.odoo_template_id === source.odoo_template_id && x.odoo_variant_id !== variantId);
      const drafted = await saveDraftsTogether(dealer.id, siblings.map((sibling) => ({ variantId: sibling.odoo_variant_id, input: { pricePaise: rule.unit_price_paise, taxBasis: rule.tax_basis, startsAt: rule.starts_at, endsAt: rule.ends_at, note: `Same as variant ${variantId}`, minQuantity: tier } })), a);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "price.applied_to_variants", entity: "price_rule", newValue: { fromVariantId: variantId, drafted }, requestId: a.requestId });
      return { drafted };
    },

    "prices.publish": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const only = Array.isArray(p.variantIds) ? intArray(p, "variantIds", 500, "Products") : undefined;
      return publish(dealer.id, only, a, "price.published");
    },

    "prices.history": async (_a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantId = optInt(p, "variantId");
      const rules = await repo.listRules(dealer.id, variantId ? { variantIds: [variantId] } : undefined);
      return { rules: rules.sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 200).map((r) => ({ id: r.id, variantId: r.odoo_variant_id, minQty: r.min_quantity ?? 1, status: r.status, pricePaise: r.unit_price_paise, taxBasis: r.tax_basis, startsAt: r.starts_at, endsAt: r.ends_at, note: r.deal_note, version: r.version, createdAt: r.created_at })) };
    },

    "prices.revert": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const ruleId = reqUuid(p, "ruleId");
      const old = (await repo.listRules(dealer.id)).find((r) => r.id === ruleId);
      if (!old) throw new DealerError("NOT_FOUND", "That price record doesn't exist");
      if (old.status === "draft") throw new DealerError("VALIDATION", "Only published prices can be restored");
      const access = (await repo.listAccess(dealer.id)).find((x) => x.odoo_variant_id === old.odoo_variant_id);
      if (!access) throw new DealerError("VALIDATION", "That product is no longer assigned to this dealer");
      // A revert is a NEW price effective now (history stays immutable), audited as its own event.
      await saveDraft(dealer.id, old.odoo_variant_id, { pricePaise: old.unit_price_paise, taxBasis: old.tax_basis, startsAt: null, endsAt: null, note: `Restored from ${old.created_at.slice(0, 10)}`, minQuantity: old.min_quantity ?? 1 }, a);
      return publish(dealer.id, [old.odoo_variant_id], a, "price.reverted");
    },

    "prices.bulkAdjust": async (a, p) => {
      if (optBool(p, "confirm") !== true) throw new DealerError("VALIDATION", "A bulk price change must be explicitly confirmed");
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const variantIds = intArray(p, "variantIds", 500, "Products");
      const percent = Number(p.percent);
      const rules = await repo.listRules(dealer.id, { statuses: ["active"], variantIds });
      const t = now();
      let drafted = 0;
      const skipped: number[] = [];
      const changes: { variantId: number; input: DraftInput }[] = [];
      for (const id of variantIds) {
        const tiers = activeTiers(rules, id, t);
        if (tiers.length === 0) {
          skipped.push(id);
          continue;
        }
        for (const tier of tiers) {
          changes.push({ variantId: id, input: { pricePaise: adjustPaiseByPercent(tier.unit_price_paise, percent), taxBasis: tier.tax_basis, startsAt: null, endsAt: null, note: `Bulk ${percent > 0 ? "+" : ""}${percent}%`, minQuantity: tier.min_quantity ?? 1 } });
        }
        drafted++;
      }
      await saveDraftsTogether(dealer.id, changes, a);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "price.bulk_adjusted", entity: "price_rule", newValue: { percent, drafted, skipped: skipped.length }, requestId: a.requestId });
      return { drafted, skipped };
    },

    "prices.copyFrom": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const source = await mustDealer(reqUuid(p, "fromDealerId", "Source dealer"));
      if (source.id === dealer.id) throw new DealerError("VALIDATION", "Choose a different dealer to copy from");
      if (!inScope(a, source.id)) throw new DealerError("NOT_FOUND", "Dealer not found");
      const withPrices = optBool(p, "withPrices") ?? true;
      const [srcAccess, srcRules, mine] = await Promise.all([repo.listAccess(source.id), repo.listRules(source.id, { statuses: ["active"] }), repo.listAccess(dealer.id)]);
      const have = new Set(mine.map((x) => x.odoo_variant_id));
      const fresh = srcAccess.filter((x) => !have.has(x.odoo_variant_id));
      let drafted = 0;
      const copies: { variantId: number; input: DraftInput }[] = [];
      if (withPrices) {
        const t = now();
        for (const x of fresh) {
          const tiers = activeTiers(srcRules, x.odoo_variant_id, t);
          for (const rule of tiers) {
            copies.push({ variantId: x.odoo_variant_id, input: { pricePaise: rule.unit_price_paise, taxBasis: rule.tax_basis, startsAt: null, endsAt: null, note: `Copied from ${source.dealer_code}`, minQuantity: rule.min_quantity ?? 1 } });
          }
          if (tiers.length) drafted++;
        }
      }
      // The products and their prices go in together, in one call.
      await saveDraftsTogether(dealer.id, copies, a, { access: fresh.map((x) => ({ dealer_id: dealer.id, odoo_template_id: x.odoo_template_id, odoo_variant_id: x.odoo_variant_id, sku: x.sku, product_name: x.product_name, is_visible: x.is_visible, is_orderable: x.is_orderable, minimum_quantity: x.minimum_quantity, quantity_multiple: x.quantity_multiple, featured_rank: x.featured_rank, updated_by: a.id })) });
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "catalog.copied", entity: "dealer", entityId: source.id, newValue: { assigned: fresh.length, drafted, withPrices }, requestId: a.requestId });
      return { assigned: fresh.length, drafted };
    },

    "prices.importPreview": async (_a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      return (await resolveImportContext(dealer.id, reqStr(p, "csv", PRICE_CSV_MAX_CHARS, "CSV"), importEdits(p))).result;
    },

    "prices.importCommit": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const skipInvalid = optBool(p, "skipInvalid") === true;
      // One look at the dealer's products, prices and Odoo; the file is then saved in a SINGLE database call
      // (new assignments, MOQ changes and draft prices together, all or nothing). Never save row by row here:
      // the database is far from this function and a big file would run out of time part-way.
      const { result: preview, access, infos } = await resolveImportContext(dealer.id, reqStr(p, "csv", PRICE_CSV_MAX_CHARS, "CSV"), importEdits(p));
      if (preview.fatal) throw new DealerError("VALIDATION", preview.fatal);
      const bad = preview.rows.filter((r) => r.status === "error");
      if (bad.length > 0 && !skipInvalid) throw new DealerError("VALIDATION", `${bad.length} row${bad.length === 1 ? " has" : "s have"} errors — fix the file or choose to skip invalid rows`, { errorRows: bad.map((r) => r.line).slice(0, 200) });
      const good = preview.rows.filter((r) => r.status === "ok" && r.variantId !== null);
      const current = new Map(access.map((x) => [x.odoo_variant_id, x]));
      // A product with several quantity tiers has several rows but is assigned (and its MOQ set) once.
      const firstOfProduct = new Set<number>();
      const oncePerProduct = good.filter((r) => !firstOfProduct.has(r.variantId!) && !!firstOfProduct.add(r.variantId!));
      const toAssign = oncePerProduct.filter((r) => !current.has(r.variantId!));
      const missingInfo = toAssign.map((r) => r.variantId!).filter((id) => !infos.has(id));
      if (missingInfo.length) for (const [id, info] of await variantInfoOrThrow(missingInfo)) infos.set(id, info);
      const newAccess: NewAccess[] = toAssign.map((r) => {
        const info = infos.get(r.variantId!)!;
        return { dealer_id: dealer.id, odoo_template_id: info.templateId, odoo_variant_id: r.variantId!, sku: info.sku, product_name: info.name, is_visible: r.visible ?? true, is_orderable: true, minimum_quantity: r.minQty ?? 1, quantity_multiple: r.qtyMultiple ?? 1, featured_rank: null, updated_by: a.id };
      });
      // MOQ and visibility changes to products the dealer already has.
      const updates: NewAccess[] = oncePerProduct.flatMap((r) => {
        const row = current.get(r.variantId!);
        if (!row) return [];
        const next = { minimum_quantity: r.minQty ?? row.minimum_quantity, quantity_multiple: r.qtyMultiple ?? row.quantity_multiple, is_visible: r.visible ?? row.is_visible };
        if (next.minimum_quantity === row.minimum_quantity && next.quantity_multiple === row.quantity_multiple && next.is_visible === row.is_visible) return [];
        const { id: _i, updated_at: _u, ...rest } = row;
        return [{ ...rest, ...next, updated_by: a.id }];
      });
      const prices = good.filter((r) => r.action !== "unchanged" && r.priceChanged).map((r) => ({ line: r.line, variantId: r.variantId!, input: { pricePaise: r.newPricePaise!, taxBasis: r.taxBasis!, startsAt: r.startsAt, endsAt: r.endsAt, note: r.note ?? "CSV import", minQuantity: r.tierQty } }));
      for (const { line, input } of prices) {
        try {
          validatePriceInput(input);
        } catch (e) {
          // Name the row, and save nothing.
          throw e instanceof DealerError ? new DealerError(e.code, `Line ${line}: ${e.message}`) : e;
        }
      }
      const drafted = await saveDraftsTogether(dealer.id, prices, a, { access: [...newAccess, ...updates] });
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "price.imported", entity: "price_rule", newValue: { rows: good.length, drafted, assigned: toAssign.length, updated: updates.length, skipped: bad.length }, requestId: a.requestId });
      return { drafted, assigned: toAssign.length, skipped: bad.length, ...(updates.length ? { updated: updates.length } : {}) };
    },

    "support.list": async (a, p) => {
      const { page, pageSize, offset } = pageParams(p, 25, 100);
      const status = optStr(p, "status", 20);
      if (status && status !== "unresolved") oneOf(status, SUPPORT_STATUSES, "Status");
      const { rows, total } = await repo.listSupportRequests({ onlyIds: scopeIds(a), status: (status ?? undefined) as SupportStatus | "unresolved" | undefined, byPriority: true, offset, limit: pageSize });
      const names = new Map((await repo.getDealers([...new Set(rows.map((r) => r.dealer_id))])).map((d) => [d.id, d.display_name]));
      return { page, pageSize, total, rows: rows.map((r) => ({ ...supportView(r), dealerId: r.dealer_id, dealerName: names.get(r.dealer_id) ?? "Dealer" })) };
    },

    "support.openCount": async (a) => ({ count: (await repo.listSupportRequests({ onlyIds: scopeIds(a), status: "open", offset: 0, limit: 1 })).total }),

    "support.update": async (a, p) => {
      const request = await repo.getSupportRequest(reqUuid(p, "id", "Request"));
      if (!request || !inScope(a, request.dealer_id)) throw new DealerError("NOT_FOUND", "Request not found");
      const status = oneOf(reqStr(p, "status", 20, "Status"), SUPPORT_STATUSES, "Status");
      const reply = "reply" in p ? optStr(p, "reply", 4000, "Reply") : request.reply;
      if (status === request.status && reply === request.reply) return { request: supportView(request) };
      const updated = await repo.updateSupportRequest(request.id, { status, reply });
      const dealer = await mustDealer(request.dealer_id);
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "support.request_updated", entity: "support_request", entityId: request.id, oldValue: { status: request.status }, newValue: { status, replied: reply !== request.reply }, requestId: a.requestId });
      if (reply !== request.reply || status === "resolved") await deps.notifier?.supportAnswered({ dealer, request: updated }).catch(() => {});
      await notifyRealtime(`dealer-orders:${dealer.id}`, "support_updated", {});
      await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
      return { request: supportView(updated) };
    },

    "preview.catalog": async (_a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const { page, pageSize } = pageParams(p, 12, 48);
      const branding = await repo.getBranding(dealer.id);
      const catalog = await buildCatalog(dealer, { q: optStr(p, "q", 100), page, pageSize, includeDrafts: true });
      // Read-only by construction: this action has no cart/order counterpart, and the dealer-facing
      // API is the only way to place an order — and it needs a real dealer session.
      return { preview: true, dealer: { displayName: dealer.display_name, legalName: dealer.legal_name }, branding, catalog };
    },

    // The admin's "Preview as dealer": the dealer portal's own screens, fed by this dealer's data. Only the
    // dealer-portal READS below are allowed (nothing that writes, places an order or sends a message), and
    // product prices include unpublished drafts, as in the catalogue preview above.
    "preview.read": async (_a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const action = reqStr(p, "readAction", 40, "Action");
      const input = (p.readPayload && typeof p.readPayload === "object" ? p.readPayload : {}) as Record<string, unknown>;
      const users = await repo.listDealerUsers(dealer.id);
      const user = (users.find((u) => u.status === "active") ?? users[0] ?? { id: "", auth_user_id: "", email: dealer.contact_email, phone: null, name: dealer.contact_name, status: "active", order_sounds_enabled: true }) as unknown as DealerUserRow;
      const s: DealerSession = { dealer, user, requestId: undefined };
      switch (action) {
        case "me.essential":
        case "me.extra":
        case "catalog.categories":
        case "support.list":
        case "products.list":
        case "products.options":
        case "team.list":
        case "account.get":
          return dealerActions[action](s, input);
        case "catalog.list": {
          const { page, pageSize } = pageParams(input, 12, 48);
          return buildCatalog(dealer, { q: optStr(input, "q", 100), page, pageSize, categoryId: optInt(input, "categoryId"), companyId: optInt(input, "companyId"), includeDrafts: true });
        }
        case "catalog.index":
          return searchIndex(dealer, true);
        case "catalog.get": {
          const templateId = reqInt(input, "templateId");
          const res = await buildCatalog(dealer, { page: 1, pageSize: 1, templateId, includeDrafts: true });
          if (res.items.length === 0) throw new DealerError("NOT_FOUND", "Product not found");
          return { product: res.items[0], related: await buildRelatedProducts(dealer, templateId) };
        }
        case "orders.list": {
          // Not the dealer's own version: that one also retries failed syncs, and a preview changes nothing.
          const { page, pageSize, offset } = pageParams(input, 20, 100);
          const status = optStr(input, "status", 20) as OrderStatus | null;
          const { rows, total } = await repo.listOrders({ dealerId: dealer.id, status: status ?? undefined, offset, limit: pageSize });
          return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), rows: rows.map(orderView) };
        }
        case "orders.get":
          return dealerActions["orders.get"](s, { ...input, live: false });
        default:
          throw new DealerError("VALIDATION", "This can't be previewed.");
      }
    },

    "orders.list": async (a, p) => {
      const { page, pageSize, offset } = pageParams(p, 25, 100);
      const dealerId = p.dealerId ? reqUuid(p, "dealerId") : undefined;
      if (dealerId && !inScope(a, dealerId)) throw new DealerError("NOT_FOUND", "Dealer not found");
      const status = optStr(p, "status", 20) as OrderStatus | null;
      // Pending-sync retries still run on every list read (preserving the "no separate worker
      // needed" design) but no longer block the HTTP response on the live Edge Function runtime
      // (perf pass) — `background()` hands the retry to EdgeRuntime.waitUntil there, so the
      // response goes out as soon as `listOrders` resolves and a retried order's new status shows
      // up on the NEXT read, matching how a real background worker would behave. In environments
      // without EdgeRuntime (tests), `background()` still awaits inline, so behavior is unchanged.
      await background(retryDue(dealerId ? [dealerId] : scopeIds(a)));
      const { rows, total } = await repo.listOrders({ forAdminList: true, dealerId, dealerIds: dealerId ? undefined : scopeIds(a), status: status ?? undefined, offset, limit: pageSize });
      const dealers = new Map((await repo.getDealers([...new Set(rows.map((r) => r.dealer_id))])).map((d) => [d.id, d]));
      return { page, pageSize, total, rows: rows.map((r) => ({ ...orderView(r), dealerId: r.dealer_id, dealerName: dealers.get(r.dealer_id)?.display_name ?? "—", dealerCode: dealers.get(r.dealer_id)?.dealer_code ?? null, lastSyncError: r.last_sync_error, retryCount: r.retry_count })) };
    },

    "orders.get": async (a, p) => {
      const order = await repo.getOrder(reqUuid(p, "id"));
      if (!order || !inScope(a, order.dealer_id)) throw new DealerError("NOT_FOUND", "Order not found");
      const [{ refreshed, deliveries, timeline, items }, dealer] = await Promise.all([orderDetail(order, order.dealer_id, false, p.live !== false), repo.getDealer(order.dealer_id)]);
      const onlinePayments = (await repo.listOnlinePayments(order.id)).map(onlinePaymentView);
      return { order: { ...orderView(refreshed), dealerId: order.dealer_id, dealerName: dealer?.display_name ?? "—", lastSyncError: refreshed.last_sync_error, retryCount: refreshed.retry_count }, deliveries, milestone: orderMilestone(refreshed, deliveries), items, timeline, onlinePayments };
    },

    "orders.retrySync": async (a, p) => {
      const order = await repo.getOrder(reqUuid(p, "id"));
      if (!order || !inScope(a, order.dealer_id)) throw new DealerError("NOT_FOUND", "Order not found");
      if (order.status !== "pending_sync") throw new DealerError("CONFLICT", "Only an order waiting for Odoo can be retried");
      const [dealer, items] = await Promise.all([mustDealer(order.dealer_id), repo.listOrderItems(order.id)]);
      const updated = await syncOrderToOdoo(dealer, order, items, { type: "admin", id: a.id });
      return { order: orderView(updated), synced: updated.status !== "pending_sync" };
    },

    // Accept/reject a draft quotation (spec §9 "confirm or cancel the linked Odoo quotation"). Both
    // actions: (1) re-check the order is STILL a quotation against Odoo's live state (never trust a
    // stale admin screen), (2) call the one Odoo write this needs, (3) only then write the portal
    // status — derived from what Odoo actually reports back, never assumed. If the Odoo call throws,
    // nothing is written and the order stays exactly as it was. The final write is an atomic
    // conditional update (WHERE status = 'quotation'): a second accept/reject racing the first gets a
    // clean CONFLICT instead of silently double-applying. The one residual race this doesn't close —
    // two concurrent admin actions on the SAME order, one confirming and one cancelling, each passing
    // their pre-check before either writes — is the same class of drift "Odoo reconciliation"
    // (orders.reconcile) already exists to catch; see Documentations MD/dealer-portal.md.
    "orders.accept": async (a, p) => {
      const order = await repo.getOrder(reqUuid(p, "id"));
      if (!order || !inScope(a, order.dealer_id)) throw new DealerError("NOT_FOUND", "Order not found");
      if (!order.odoo_sale_order_id) throw new DealerError("CONFLICT", "This order hasn't synced to Odoo yet — retry the sync first");
      const dealer = await mustDealer(order.dealer_id);
      const fresh = await refreshOrderStatus(order.dealer_id, order);
      if (fresh.status !== "quotation") {
        throw new DealerError("CONFLICT", fresh.status === "confirmed" ? "This order is already confirmed" : `An order that is ${fresh.status} can't be accepted`);
      }
      let result: { state: string; amountTotalPaise: number };
      try {
        result = await odoo.confirmOrder(fresh.odoo_sale_order_id!);
      } catch (err) {
        console.error(`[dealer-orders] accept failed for ${order.id}:`, err instanceof Error ? err.message : err);
        throw new DealerError("ODOO_UNAVAILABLE", "Couldn't confirm this order in Odoo right now — please try again shortly");
      }
      const mapped = ODOO_STATE_TO_STATUS[result.state] ?? "confirmed";
      const updated = await repo.updateOrderIfStatus(fresh.id, "quotation", { status: mapped });
      if (!updated) throw new DealerError("CONFLICT", "This order was just updated by someone else — reload and try again");
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "order.accepted", entity: "order", entityId: order.id, oldValue: { status: "quotation" }, newValue: { status: updated.status }, requestId: a.requestId });
      if (deps.notifier) {
        try {
          await deps.notifier.orderDecision({ dealer, order: updated, decision: "accepted" });
        } catch {
          /* a failed email never fails the decision */
        }
      }
      // `cause` lets the dealer's toast distinguish "an admin just decided this" from a routine
      // Odoo-drift status refresh or a tracking update — both also fire this same event/channel.
      await notifyRealtime(`dealer-orders:${dealer.id}`, "order_updated", { orderId: order.id, orderNumber: updated.order_number, status: updated.status, cause: "accepted" });
      await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
      return { order: orderView(updated) };
    },

    "orders.reject": async (a, p) => {
      const order = await repo.getOrder(reqUuid(p, "id"));
      if (!order || !inScope(a, order.dealer_id)) throw new DealerError("NOT_FOUND", "Order not found");
      const reason = reqStr(p, "reason", 500, "Rejection reason");
      if (!order.odoo_sale_order_id) throw new DealerError("CONFLICT", "This order hasn't synced to Odoo yet — retry the sync first");
      const dealer = await mustDealer(order.dealer_id);
      const fresh = await refreshOrderStatus(order.dealer_id, order);
      if (fresh.status !== "quotation") {
        throw new DealerError("CONFLICT", fresh.status === "cancelled" ? "This order was already rejected or cancelled" : `An order that is ${fresh.status} can't be rejected`);
      }
      let result: { state: string; amountTotalPaise: number };
      try {
        result = await odoo.cancelOrder(fresh.odoo_sale_order_id!);
      } catch (err) {
        console.error(`[dealer-orders] reject failed for ${order.id}:`, err instanceof Error ? err.message : err);
        throw new DealerError("ODOO_UNAVAILABLE", "Couldn't cancel this order in Odoo right now — please try again shortly");
      }
      const mapped = ODOO_STATE_TO_STATUS[result.state] ?? "cancelled";
      const updated = await repo.updateOrderIfStatus(fresh.id, "quotation", { status: mapped, rejection_reason: reason });
      if (!updated) throw new DealerError("CONFLICT", "This order was just updated by someone else — reload and try again");
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "order.rejected", entity: "order", entityId: order.id, oldValue: { status: "quotation" }, newValue: { status: updated.status, reason }, requestId: a.requestId });
      if (deps.notifier) {
        try {
          await deps.notifier.orderDecision({ dealer, order: updated, decision: "rejected", reason });
        } catch {
          /* a failed email never fails the decision */
        }
      }
      await notifyRealtime(`dealer-orders:${dealer.id}`, "order_updated", { orderId: order.id, orderNumber: updated.order_number, status: updated.status, cause: "rejected", reason: updated.rejection_reason });
      await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
      return { order: orderView(updated) };
    },

    // Manual fulfillment tracking (spec: "manual tracking stuff should be in admin portal"): an
    // admin sets carrier/reference/milestone/ETA/note by hand — real human-entered data, not the
    // system guessing — which the dealer sees immediately over the same realtime channel already
    // used for status changes (order_updated on dealer-orders:{dealerId}), no separate push needed.
    "orders.trackingUpdate": async (a, p) => {
      const order = await repo.getOrder(reqUuid(p, "id"));
      if (!order || !inScope(a, order.dealer_id)) throw new DealerError("NOT_FOUND", "Order not found");
      if (order.status !== "confirmed" && order.status !== "completed") {
        throw new DealerError("CONFLICT", "Tracking can only be set once an order is confirmed");
      }
      if (paymentLocked(order)) throw new DealerError("CONFLICT", "Payment is not done yet. Mark the payment as received first");
      const carrier = optStr(p, "carrier", 80, "Carrier");
      const ref = optStr(p, "trackingRef", 100, "Tracking reference");
      const url = optStr(p, "trackingUrl", 500, "Tracking URL");
      if (url && !/^https:\/\//i.test(url)) throw new DealerError("VALIDATION", "Tracking URL must start with https://");
      const milestoneRaw = optStr(p, "milestone", 30, "Milestone");
      if (milestoneRaw && !(MANUAL_TRACKING_MILESTONES as readonly string[]).includes(milestoneRaw)) {
        throw new DealerError("VALIDATION", `Milestone must be one of: ${MANUAL_TRACKING_MILESTONES.join(", ")}`);
      }
      const eta = optStr(p, "eta", 10, "Estimated delivery");
      const note = optStr(p, "note", 500, "Note");
      const dealer = await mustDealer(order.dealer_id);
      const before = { carrier: order.tracking_carrier, ref: order.tracking_ref, url: order.tracking_url, milestone: order.tracking_milestone, eta: order.tracking_eta, note: order.tracking_note };
      const updated = await repo.updateOrder(order.id, {
        tracking_carrier: carrier,
        tracking_ref: ref,
        tracking_url: url,
        tracking_milestone: (milestoneRaw as OrderMilestone) || null,
        tracking_eta: eta,
        tracking_note: note,
        tracking_updated_at: now().toISOString(),
        tracking_updated_by: a.id,
      });
      const after = { carrier: updated.tracking_carrier, ref: updated.tracking_ref, url: updated.tracking_url, milestone: updated.tracking_milestone, eta: updated.tracking_eta, note: updated.tracking_note };
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: "order.tracking_updated", entity: "order", entityId: order.id, oldValue: before, newValue: after, requestId: a.requestId });
      await notifyRealtime(`dealer-orders:${dealer.id}`, "order_updated", { orderId: order.id, orderNumber: updated.order_number, status: updated.status, cause: "tracking_updated", milestone: updated.tracking_milestone });
      // Also tells any other open admin view (another tab, another admin, the sidebar/tab badges) to
      // refetch — the same generic "something changed" signal orders.accept/reject already send, so a
      // tracking edit from one admin session is reflected live everywhere else too, not just the dealer.
      await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
      const deliveries = await fetchDeliveries(updated);
      return { order: orderView(updated), milestone: orderMilestone(updated, deliveries) };
    },

    /** Unlocks the stages after "Confirmed". Undo is only for a mistake, before any stage is set. */
    "orders.setPayment": async (a, p) => {
      const order = await repo.getOrder(reqUuid(p, "id"));
      if (!order || !inScope(a, order.dealer_id)) throw new DealerError("NOT_FOUND", "Order not found");
      const received = optBool(p, "received");
      if (received === undefined) throw new DealerError("VALIDATION", "Choose whether the payment is received");
      if (order.status !== "confirmed" && order.status !== "completed") throw new DealerError("CONFLICT", "Payment can only be marked once an order is confirmed");
      if (received === !!order.payment_received_at) throw new DealerError("CONFLICT", received ? "This payment is already marked as received" : "This payment isn't marked as received");
      if (!received && order.payment_method === "razorpay") throw new DealerError("CONFLICT", "The dealer paid this online through Razorpay, so it can't be undone here. If the money has to go back, refund it in Razorpay");
      if (!received && order.tracking_milestone) throw new DealerError("CONFLICT", "This order has already moved ahead, so its payment can't be undone");
      const dealer = await mustDealer(order.dealer_id);
      // Marking is conditional: if the dealer's online payment lands at the same moment, only one of the two is applied.
      const updated = received
        ? await repo.updateOrderIfUnpaid(order.id, { payment_received_at: now().toISOString(), payment_received_by: a.id, payment_method: "manual", payment_amount_paise: order.total_paise, payment_reference: null })
        : await repo.updateOrder(order.id, { payment_received_at: null, payment_received_by: null, payment_method: null, payment_amount_paise: null, payment_reference: null });
      if (!updated) throw new DealerError("CONFLICT", "This payment is already marked as received");
      await audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event: received ? "order.payment_received" : "order.payment_undone", entity: "order", entityId: order.id, newValue: received ? { totalPaise: order.total_paise, amountPaise: order.total_paise, method: "manual" } : { totalPaise: order.total_paise }, requestId: a.requestId });
      await notifyRealtime(`dealer-orders:${dealer.id}`, "order_updated", { orderId: order.id, orderNumber: updated.order_number, status: updated.status, cause: received ? "payment_received" : "payment_undone" });
      await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
      return { order: orderView(updated) };
    },

    // Reconciliation report (spec §11): every dealer order vs. the authoritative Odoo record.
    "orders.reconcile": async (a) => {
      const { rows } = await repo.listOrders({ dealerIds: scopeIds(a), offset: 0, limit: 200 });
      const withOdoo = rows.filter((o) => o.odoo_sale_order_id);
      let states = new Map<number, { state: string; amountTotalPaise: number }>();
      let odooReachable = true;
      try {
        states = withOdoo.length ? await odoo.getOrderStates(withOdoo.map((o) => o.odoo_sale_order_id!)) : states;
      } catch {
        odooReachable = false;
      }
      const dealers = new Map((await repo.getDealers([...new Set(rows.map((o) => o.dealer_id))])).map((d) => [d.id, d.display_name]));
      const issues: { orderId: string; orderNumber: string; dealerName: string; kind: string; detail: string }[] = [];
      const t = now().getTime();
      for (const o of rows) {
        const base = { orderId: o.id, orderNumber: o.order_number, dealerName: dealers.get(o.dealer_id) ?? "—" };
        if (o.status === "pending_sync" && t - Date.parse(o.created_at) > PENDING_STALE_MS) issues.push({ ...base, kind: "pending_too_long", detail: `Not in Odoo after ${Math.round((t - Date.parse(o.created_at)) / 60000)} min${o.last_sync_error ? ` — ${o.last_sync_error}` : ""}` });
        if (!o.odoo_sale_order_id || !odooReachable) continue;
        const od = states.get(o.odoo_sale_order_id);
        if (!od) {
          issues.push({ ...base, kind: "missing_in_odoo", detail: `Odoo order ${o.odoo_order_name ?? o.odoo_sale_order_id} was not found (deleted?)` });
          continue;
        }
        const mapped = ODOO_STATE_TO_STATUS[od.state];
        if (mapped && mapped !== o.status) issues.push({ ...base, kind: "status_mismatch", detail: `Portal says ${o.status}, Odoo says ${od.state}` });
        if (Math.abs(od.amountTotalPaise - o.total_paise) > 100) issues.push({ ...base, kind: "amount_mismatch", detail: `Portal total ${o.total_paise / 100}, Odoo total ${od.amountTotalPaise / 100}` });
      }
      return { checkedAt: now().toISOString(), checked: rows.length, odooReachable, issues };
    },

    // Admin sidebar "Dealers" badge + the Dealers list "Order alerts" column share this exact
    // meaning: orders synced to Odoo and still awaiting an admin accept/reject decision.
    "orders.pendingCount": async (a) => ({ count: await repo.countOrdersAwaitingDecision(scopeIds(a)) }),

    "audit.list": async (a, p) => {
      const dealer = await mustDealer(reqUuid(p, "dealerId"));
      const { page, pageSize, offset } = pageParams(p, 50, 200);
      const category = optStr(p, "category", 30);
      const search = optStr(p, "search", 100);
      const fromRaw = optStr(p, "from", 40);
      const toRaw = optStr(p, "to", 40);
      const fromIso = fromRaw && !Number.isNaN(Date.parse(fromRaw)) ? new Date(fromRaw).toISOString() : undefined;
      // A bare date (no time, e.g. "2026-12-07" from a <input type="date">) means "through the end of
      // that day" for a "to" bound — otherwise it would cut off at that day's midnight UTC.
      const toIso = toRaw && !Number.isNaN(Date.parse(toRaw)) ? new Date(Date.parse(toRaw) + (/^\d{4}-\d{2}-\d{2}$/.test(toRaw) ? 24 * 60 * 60 * 1000 - 1 : 0)).toISOString() : undefined;
      // Dealers' products have their own History, so nothing about them is listed here.
      const { rows, total } = await repo.listAudit({ dealerId: dealer.id, offset, limit: pageSize, category: category ?? undefined, fromIso, toIso, search: search ?? undefined, exceptEntity: "product_request" });
      // Team events name the person they were done to, so those ids are looked up too.
      const people = await peopleNames(dealer, rows.flatMap((r) => [r.actor_id, r.entity === "dealer_user" ? r.entity_id : null]));
      const lookups = await activityLookups(rows, scopeIds(a));
      // This dealer's logins, so "Who" can say which sign-in it was and let a missing name be added.
      const accounts = Object.fromEntries((await repo.listDealerUsers(dealer.id)).map((u) => [u.auth_user_id, { userId: u.id, login: userContact(u).email ?? u.phone ?? null, named: !!u.full_name }]));
      return { page, pageSize, total, lookups: { ...lookups, people, accounts }, rows: rows.map((r) => ({ id: r.id, at: r.created_at, actorType: r.actor_type, actorId: r.actor_id, actorName: r.actor_id ? people[r.actor_id] : undefined, event: r.event_type, entity: r.entity, entityId: r.entity_id, oldValue: r.old_value, newValue: r.new_value })) };
    },

    // Alerting for unusual failed access (spec §10): denied/cross-tenant attempts in the last 24 h.
    "security.summary": async (a) => {
      const since = new Date(now().getTime() - 24 * 60 * 60 * 1000).toISOString();
      const counts = await repo.countAudit({ eventTypes: ["security.denied", "security.cross_tenant_denied"], sinceIso: since, dealerIds: scopeIds(a) });
      const denied = counts["security.denied"] ?? 0;
      const cross = counts["security.cross_tenant_denied"] ?? 0;
      return { sinceHours: 24, denied, crossTenant: cross, alert: denied + cross >= 5 || cross > 0 };
    },

    "roles.listManagers": async () => {
      const managers = await repo.listAdminsByRole("dealer_manager");
      const grants = await Promise.all(managers.map((m) => repo.getAdminGrant(m.id)));
      return { managers: managers.map((m, i) => ({ userId: m.id, name: m.fullName, dealerIds: grants[i]?.dealer_ids ?? null, hasGrant: !!grants[i], canManagePricing: grants[i]?.can_manage_pricing ?? false })) };
    },

    "roles.setGrant": async (a, p) => {
      const userId = reqUuid(p, "userId", "User");
      const managers = await repo.listAdminsByRole("dealer_manager");
      if (!managers.some((m) => m.id === userId)) throw new DealerError("VALIDATION", "That account doesn't have the Dealer manager role — assign it under Settings → Admin users first");
      let dealerIds: string[] | null = null;
      if (Array.isArray(p.dealerIds)) {
        dealerIds = [...new Set(p.dealerIds.map(String))].slice(0, 500);
        for (const id of dealerIds) await mustDealer(id);
      }
      const grant = await repo.upsertAdminGrant({ auth_user_id: userId, dealer_ids: dealerIds, can_manage_pricing: optBool(p, "canManagePricing") === true, granted_by: a.id });
      await audit({ dealerId: null, actorType: "admin", actorId: a.id, event: "roles.grant_set", entity: "admin_grant", entityId: userId, newValue: { dealerIds: grant.dealer_ids === null ? "all" : grant.dealer_ids.length, pricing: grant.can_manage_pricing }, requestId: a.requestId });
      return { grant };
    },
  };

  async function saveDraft(dealerId: string, variantId: number, input: { pricePaise: number; taxBasis: "exclusive" | "inclusive"; startsAt?: string | null; endsAt?: string | null; note?: string | null; minQuantity?: number }, a: AdminActor, quiet = false) {
    validatePriceInput(input);
    const tier = input.minQuantity ?? 1;
    const access = (await repo.listAccess(dealerId)).find((x) => x.odoo_variant_id === variantId);
    if (!access) throw new DealerError("VALIDATION", "Assign this product to the dealer before setting a price");
    const existingDrafts = (await repo.listRules(dealerId, { statuses: ["draft"], variantIds: [variantId] })).filter((d) => (d.min_quantity ?? 1) === tier);
    await repo.deleteDraftRules(dealerId, existingDrafts.map((d) => d.id));
    const rule = await repo.insertRule({
      dealer_id: dealerId,
      odoo_variant_id: variantId,
      min_quantity: tier,
      unit_price_paise: input.pricePaise,
      currency: "INR",
      tax_basis: input.taxBasis,
      starts_at: input.startsAt ? new Date(input.startsAt).toISOString() : null,
      ends_at: input.endsAt ? new Date(input.endsAt).toISOString() : null,
      status: "draft",
      deal_note: input.note ?? null,
      created_by: a.id,
    });
    if (!quiet) {
      await audit({ dealerId, actorType: "admin", actorId: a.id, event: "price.draft_saved", entity: "price_rule", entityId: rule.id, newValue: { variantId, minQty: tier, pricePaise: input.pricePaise, taxBasis: input.taxBasis, startsAt: rule.starts_at, endsAt: rule.ends_at }, requestId: a.requestId });
    }
    return { rule: priceView(rule) };
  }

  type DraftInput = { pricePaise: number; taxBasis: "exclusive" | "inclusive"; startsAt?: string | null; endsAt?: string | null; note?: string | null; minQuantity?: number };

  /**
   * Many drafts (and optionally product assignments) in ONE database call, all or nothing. Use this for
   * anything that saves more than a couple of prices: `saveDraft` costs several round trips per price,
   * and the database is far from the function (an import of 422 rows once ran out of time). Every row is
   * checked before anything is written. When two rows name the same product and tier, the later one wins.
   * `audit` also writes the usual "draft saved" entry per row, in one more call.
   */
  async function saveDraftsTogether(dealerId: string, entries: { variantId: number; input: DraftInput }[], a: AdminActor, opts: { access?: NewAccess[]; audit?: boolean } = {}): Promise<number> {
    const access = opts.access ?? [];
    if (entries.length === 0 && access.length === 0) return 0;
    const byKey = new Map<string, NewRule>();
    for (const { variantId, input } of entries) {
      validatePriceInput(input);
      const tier = input.minQuantity ?? 1;
      byKey.set(`${variantId}:${tier}`, {
        dealer_id: dealerId,
        odoo_variant_id: variantId,
        min_quantity: tier,
        unit_price_paise: input.pricePaise,
        currency: "INR",
        tax_basis: input.taxBasis,
        starts_at: input.startsAt ? new Date(input.startsAt).toISOString() : null,
        ends_at: input.endsAt ? new Date(input.endsAt).toISOString() : null,
        status: "draft",
        deal_note: input.note ?? null,
        created_by: a.id,
      });
    }
    const drafts = [...byKey.values()];
    const saved = await repo.saveDraftBatch(dealerId, { access, drafts });
    if (opts.audit && drafts.length) {
      const ids = new Map(saved.map((s) => [`${s.variantId}:${s.minQty}`, s.id]));
      const entries: NewAudit[] = drafts.map((d) => ({
        dealer_id: dealerId,
        actor_type: "admin",
        actor_id: a.id,
        event_type: "price.draft_saved",
        entity: "price_rule",
        entity_id: ids.get(`${d.odoo_variant_id}:${d.min_quantity}`) ?? null,
        old_value: null,
        new_value: { variantId: d.odoo_variant_id, minQty: d.min_quantity, pricePaise: d.unit_price_paise, taxBasis: d.tax_basis, startsAt: d.starts_at, endsAt: d.ends_at },
        request_id: a.requestId ?? null,
      }));
      await repo.appendAuditBatch(entries);
    }
    return drafts.length;
  }

  async function publish(dealerId: string, only: number[] | undefined, a: AdminActor, event: string) {
    const [draftsAll, actives] = await Promise.all([repo.listRules(dealerId, { statuses: ["draft"] }), repo.listRules(dealerId, { statuses: ["active"] })]);
    const drafts = only ? draftsAll.filter((d) => only.includes(d.odoo_variant_id)) : draftsAll;
    if (drafts.length === 0) throw new DealerError("VALIDATION", "There are no draft prices to publish");
    const plan = planPublish(drafts, actives, now());
    await repo.applyPricePlan(dealerId, plan);
    const t = now();
    await audit({
      dealerId,
      actorType: "admin",
      actorId: a.id,
      event,
      entity: "price_rule",
      oldValue: drafts.map((d) => ({ variantId: d.odoo_variant_id, minQty: d.min_quantity ?? 1, pricePaise: resolveActiveRule(actives, d.odoo_variant_id, t, d.min_quantity ?? 1)?.unit_price_paise ?? null })),
      newValue: drafts.map((d) => ({ variantId: d.odoo_variant_id, minQty: d.min_quantity ?? 1, pricePaise: d.unit_price_paise, taxBasis: d.tax_basis, startsAt: d.starts_at, endsAt: d.ends_at })),
      requestId: a.requestId,
    });
    return { published: drafts.length, expired: plan.expireIds.length };
  }

  /**
   * Reads the file against the dealer's products, prices and Odoo, once. Also hands back what it read
   * (`access`, `infos`) so the commit does not have to ask again. Lookups go through Maps, so the work
   * grows with the file, not with file size times catalogue size.
   */
  /**
   * The changes made to file rows in the import preview (`edits`: [{ line, price, tax, from, until, moq, visible }]).
   * They are laid over the file rows and checked exactly like file cells; the browser never decides what is valid.
   */
  function importEdits(p: Payload): Record<number, PriceRowEdit> {
    const raw = p.edits;
    if (raw === undefined || raw === null) return {};
    if (!Array.isArray(raw) || raw.length > PRICE_CSV_MAX_ROWS) throw new DealerError("VALIDATION", `Send at most ${PRICE_CSV_MAX_ROWS} edits`);
    const names = { price: "price", tax: "tax", from: "start", until: "end", moq: "moq", visible: "visible" } as const;
    const out: Record<number, PriceRowEdit> = {};
    for (const item of raw) {
      const o = asPayload(item);
      const line = reqInt(o, "line", 2, PRICE_CSV_MAX_ROWS + 1, "Line");
      const edit: PriceRowEdit = {};
      for (const [key, column] of Object.entries(names)) {
        if (!(key in o)) continue;
        const v = o[key];
        if (typeof v !== "string" || v.length > 40) throw new DealerError("VALIDATION", `Line ${line}: ${key} must be text of at most 40 characters`);
        edit[column] = v;
      }
      out[line] = { ...out[line], ...edit };
    }
    return out;
  }

  async function resolveImportContext(dealerId: string, csv: string, edits: Record<number, PriceRowEdit> = {}) {
    const parsed = parsePriceCsv(csv, edits);
    if (parsed.fatal) return { result: { fatal: parsed.fatal, rows: [] as ImportRow[], summary: { total: 0, ok: 0, errors: 0 } }, access: [] as AccessRow[], infos: new Map<number, OdooVariantInfo>() };
    const [access, rules] = await Promise.all([repo.listAccess(dealerId), repo.listRules(dealerId, { statuses: ["active", "draft"] })]);
    const t = now();
    const accessByVariant = new Map(access.map((x) => [x.odoo_variant_id, x]));
    const rulesByVariant = new Map<number, PriceRuleRow[]>();
    for (const rule of rules) {
      const list = rulesByVariant.get(rule.odoo_variant_id);
      if (list) list.push(rule);
      else rulesByVariant.set(rule.odoo_variant_id, [rule]);
    }
    const skus = [...new Set(parsed.rows.filter((r) => r.variantId === null).map((r) => r.sku).filter(Boolean))];
    const found = await wrapOdoo(() => odoo.findVariantsBySku(skus));
    const ids = [...new Set(parsed.rows.flatMap((r) => (r.variantId === null ? [] : [r.variantId])))];
    const byId = ids.length ? await variantInfoOrThrow(ids) : new Map<number, OdooVariantInfo>();
    const infos = new Map(byId);
    const seen = new Set<string>();
    const rows: ImportRow[] = parsed.rows.map((r) => {
      const errors = [...r.errors];
      let variant: OdooVariantInfo | null = null;
      // A template row names the product by its number; hand-made CSVs name it by SKU.
      const numbered = r.variantId !== null;
      const row = numbered ? (accessByVariant.get(r.variantId!) ?? null) : null;
      if (numbered) {
        variant = byId.get(r.variantId!) ?? null;
        if (!variant && !row) errors.push(`Product #${r.variantId} was not found in the catalogue`);
      } else {
        const matches = found.get(r.sku) ?? [];
        if (r.sku && matches.length === 0) errors.push(`SKU "${r.sku}" was not found in the catalogue`);
        else if (matches.length > 1) errors.push(`SKU "${r.sku}" matches ${matches.length} variants — use a variant-level SKU`);
        else if (matches.length === 1) variant = matches[0];
      }
      if (variant) infos.set(variant.variantId, variant);
      const variantId = numbered ? (variant || row ? r.variantId : null) : (variant?.variantId ?? null);
      const accessRow = row ?? (variantId !== null ? accessByVariant.get(variantId) ?? null : null);
      const ruleList = variantId !== null ? (rulesByVariant.get(variantId) ?? []) : [];
      if (variantId !== null) {
        const key = `${variantId}:${r.tierQty}`;
        if (seen.has(key)) errors.push("This product appears more than once in the file");
        seen.add(key);
      }
      const live = variantId !== null ? (activeTiers(ruleList, variantId, t).find((x) => (x.min_quantity ?? 1) === r.tierQty) ?? null) : null;
      // The template was filled from what the grid shows: the draft if there is one, else the live price.
      const shown = (numbered ? ruleList.find((x) => x.status === "draft" && (x.min_quantity ?? 1) === r.tierQty) : null) ?? live;
      const newPricePaise = r.priceRupees !== null ? rupeesToPaise(r.priceRupees) : null;
      const taxBasis = r.taxBasis ?? shown?.tax_basis ?? "exclusive";
      const assigned = !!accessRow;
      if (numbered && newPricePaise === null && (r.startsAt || r.endsAt)) errors.push("Enter a dealer price to use these dates");

      // An uploaded template row is "unchanged" when it still says what the grid says; its dates are compared by day.
      const datesDiffer = numbered ? istDay(r.startsAt) !== istDay(shown?.starts_at) || istDay(r.endsAt) !== istDay(shown?.ends_at) : !!r.startsAt || !!r.endsAt;
      const priceChanged = newPricePaise !== null && (!shown || shown.unit_price_paise !== newPricePaise || shown.tax_basis !== taxBasis || datesDiffer);
      const changes: string[] = [];
      if (priceChanged) changes.push("price");
      if (r.minQty !== null && r.minQty !== (accessRow?.minimum_quantity ?? 1)) changes.push("MOQ");
      if (r.visible !== null && r.visible !== (accessRow?.is_visible ?? true)) changes.push("visibility");
      const adds = variantId !== null && !assigned;
      // An untouched row is never an error, even if the product has since left the catalogue.
      if (variant && !variant.purchasable && (!numbered || changes.length > 0 || adds)) errors.push(`${variant.name} is not available in the catalogue (archived or unpublished)`);
      const action: ImportRow["action"] = errors.length ? "error" : numbered && !changes.length && !adds ? "unchanged" : !numbered && !priceChanged ? "unchanged" : !live && priceChanged ? "create" : "update";
      return {
        line: r.line,
        sku: r.sku,
        status: errors.length ? "error" : "ok",
        errors,
        productName: variant?.name ?? accessRow?.product_name ?? null,
        productSku: variant?.sku ?? (r.sku || null),
        publicPricePaise: variant?.publicPricePaise ?? null,
        variantId,
        assigned,
        currentPricePaise: shown?.unit_price_paise ?? null,
        newPricePaise,
        taxBasis,
        tierQty: r.tierQty,
        minQty: r.minQty,
        qtyMultiple: r.qtyMultiple,
        visible: r.visible,
        priceChanged,
        changes,
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        note: r.note,
        edited: r.edited,
        action,
      };
    });
    const errorCount = rows.filter((r) => r.status === "error").length;
    return { result: { fatal: null as string | null, rows, summary: { total: rows.length, ok: rows.length - errorCount, errors: errorCount } }, access, infos };
  }

  // ------------------------------------------------------------------------------------------
  // DEALER actions — identity always comes from the session
  // ------------------------------------------------------------------------------------------

  const dealerActions: Record<string, DealerHandler> = {
    ...products.dealer,

    me: async (s) => {
      const { dealer } = s;
      const [branding, access, rules, cart, orders, offers] = await Promise.all([repo.getBranding(dealer.id), repo.listAccess(dealer.id), repo.listRules(dealer.id, { statuses: ["active"] }), repo.listCart(dealer.id), repo.listOrders({ dealerId: dealer.id, offset: 0, limit: 5 }), repo.listOffers(dealer.id)]);
      const t = now();
      const visible = access.filter((a) => a.is_visible);
      const orderable = visible.filter((a) => a.is_orderable && resolveActiveRule(rules, a.odoo_variant_id, t, a.minimum_quantity)).length;
      const counts = await repo.countOrdersByStatus(dealer.id);
      const open = (counts.pending_sync ?? 0) + (counts.quotation ?? 0) + (counts.confirmed ?? 0);
      const used = dealer.credit_limit_paise ? await repo.sumOpenOrders(dealer.id) : 0;
      let featured: Awaited<ReturnType<typeof buildCatalog>>["items"] = [];
      try {
        featured = (await buildCatalog(dealer, { page: 1, pageSize: 4, featuredOnly: true })).items;
      } catch {
        /* the dashboard still renders without the featured strip */
      }
      return {
        dealer: { id: dealer.id, code: dealer.dealer_code, displayName: dealer.display_name, legalName: dealer.legal_name, status: dealer.status, portalSlug: dealer.portal_slug },
        user: { email: s.user.email, name: dealerUserName(dealer, s.user), orderSoundsEnabled: s.user.order_sounds_enabled !== false },
        branding: branding ? { logoPath: branding.logo_path, coverPath: branding.cover_path, accentColor: branding.accent_color, tagline: branding.tagline, welcomeText: branding.welcome_text, deliteMark: branding.delite_mark ?? "footer" } : null,
        terms: { purchaseMethod: dealer.purchase_method, paymentTerms: dealer.payment_terms, shippingLabel: shippingFor(dealer).label },
        support: { name: dealer.support_name ?? null, email: dealer.support_email ?? null, phone: dealer.support_phone ?? null },
        credit: dealer.credit_limit_paise ? { limitPaise: dealer.credit_limit_paise, usedPaise: used, availablePaise: Math.max(0, dealer.credit_limit_paise - used) } : null,
        offers: offers.filter((o) => o.is_active && (!o.starts_at || Date.parse(o.starts_at) <= t.getTime()) && (!o.ends_at || t.getTime() < Date.parse(o.ends_at))).map((o: OfferRow) => ({ id: o.id, title: o.title, body: o.body, endsAt: o.ends_at })),
        stats: { assignedProducts: visible.length, orderableProducts: orderable, totalOrders: Object.values(counts).reduce((x, y) => x + y, 0), openOrders: open, cartLines: cart.length },
        recentOrders: orders.rows.map(orderView),
        featured,
      };
    },


    // Bell notifications: derived from the existing audit trail (no new table) — order decisions
    // and fulfillment milestones only (DEALER_NOTIFIABLE_EVENTS), never a dealer's own `order.placed`
    // or internal sync-failure detail. Read state is a single timestamp, same pattern as the
    // existing `sessions_revoked_before`.
    "notifications.list": async (s) => {
      const { rows } = await repo.listAudit({ dealerId: s.dealer.id, offset: 0, limit: 30, entity: "order" });
      const notifiable = rows.filter((r) => DEALER_NOTIFIABLE_EVENTS.has(r.event_type));
      const orderIds = [...new Set(notifiable.map((r) => r.entity_id).filter((x): x is string => !!x))];
      const orders = await Promise.all(orderIds.map((id) => repo.getOrder(id)));
      const orderById = new Map(orders.filter((o): o is OrderRow => !!o).map((o) => [o.id, o]));
      const seenBefore = s.user.notifications_seen_before;
      return {
        seenBefore,
        items: notifiable.map((r) => ({
          id: r.id,
          at: r.created_at,
          event: r.event_type,
          orderId: r.entity_id,
          orderNumber: r.entity_id ? orderById.get(r.entity_id)?.order_number ?? null : null,
          unread: !seenBefore || r.created_at > seenBefore,
        })),
      };
    },
    "notifications.markSeen": async (s) => {
      await repo.updateDealerUser(s.user.id, { notifications_seen_before: now().toISOString() });
      return { ok: true };
    },

    // Fast path for the dealer shell's first paint: everything needed to render the chrome
    // (header/branding/nav/cart badge) with zero Odoo calls — pure DB reads only. The shell no
    // longer blocks on `me`'s featured-catalog Odoo round trip before showing anything (perf
    // pass — see Documentations MD/dealer-portal-performance-2026-12.md).
    "me.essential": async (s) => {
      const { dealer } = s;
      const [branding, cart] = await Promise.all([repo.getBranding(dealer.id), repo.listCart(dealer.id)]);
      return {
        dealer: { id: dealer.id, code: dealer.dealer_code, displayName: dealer.display_name, legalName: dealer.legal_name, status: dealer.status, portalSlug: dealer.portal_slug },
        user: { email: s.user.email, name: dealerUserName(dealer, s.user), orderSoundsEnabled: s.user.order_sounds_enabled !== false },
        branding: branding ? { logoPath: branding.logo_path, coverPath: branding.cover_path, accentColor: branding.accent_color, tagline: branding.tagline, welcomeText: branding.welcome_text, deliteMark: branding.delite_mark ?? "footer" } : null,
        terms: { purchaseMethod: dealer.purchase_method, paymentTerms: dealer.payment_terms, shippingLabel: shippingFor(dealer).label },
        support: { name: dealer.support_name ?? null, email: dealer.support_email ?? null, phone: dealer.support_phone ?? null },
        cartLines: cart.length,
      };
    },

    // Slower, non-essential dashboard data — order counts, credit, offers, recent orders, and the
    // featured-products strip (the one part of `me` that hits Odoo). The shell fetches this AFTER
    // first paint, in the background; a failure here must never block or break the portal.
    // `part` asks for one half: "numbers" (database only, answered next to it) or "featured" (Odoo).
    "me.extra": async (s, p) => {
      const { dealer } = s;
      const part = optStr(p, "part", 10);
      // The dashboard still renders without the featured strip.
      const strip = part === "numbers" ? Promise.resolve([]) : buildCatalog(dealer, { page: 1, pageSize: 4, featuredOnly: true }).then((c) => c.items, () => []);
      if (part === "featured") return { featured: await strip };
      const [access, rules, orders, offers, counts, used] = await Promise.all([
        repo.listAccess(dealer.id),
        repo.listRules(dealer.id, { statuses: ["active"] }),
        repo.listOrders({ dealerId: dealer.id, offset: 0, limit: 5 }),
        repo.listOffers(dealer.id),
        repo.countOrdersByStatus(dealer.id),
        dealer.credit_limit_paise ? repo.sumOpenOrders(dealer.id) : 0,
      ]);
      const t = now();
      const visible = access.filter((a) => a.is_visible);
      const orderable = visible.filter((a) => a.is_orderable && resolveActiveRule(rules, a.odoo_variant_id, t, a.minimum_quantity)).length;
      const open = (counts.pending_sync ?? 0) + (counts.quotation ?? 0) + (counts.confirmed ?? 0);
      return {
        credit: dealer.credit_limit_paise ? { limitPaise: dealer.credit_limit_paise, usedPaise: used, availablePaise: Math.max(0, dealer.credit_limit_paise - used) } : null,
        offers: offers.filter((o) => o.is_active && (!o.starts_at || Date.parse(o.starts_at) <= t.getTime()) && (!o.ends_at || t.getTime() < Date.parse(o.ends_at))).map((o: OfferRow) => ({ id: o.id, title: o.title, body: o.body, endsAt: o.ends_at })),
        stats: { assignedProducts: visible.length, orderableProducts: orderable, totalOrders: Object.values(counts).reduce((x, y) => x + y, 0), openOrders: open },
        recentOrders: orders.rows.map(orderView),
        featured: await strip,
      };
    },

    "catalog.list": async (s, p) => {
      const { page, pageSize } = pageParams(p, 12, 48);
      return buildCatalog(s.dealer, { q: optStr(p, "q", 100), page, pageSize, categoryId: optInt(p, "categoryId"), companyId: optInt(p, "companyId") });
    },

    "catalog.index": async (s) => searchIndex(s.dealer),

    // Category navigation scoped to THIS dealer's assigned products only. Brand categories are
    // flagged as companies; with a company chosen, the other categories count only its products.
    "catalog.categories": async (s, p) => {
      const companyId = optInt(p, "companyId");
      const { ordered } = await assignedTemplates(s.dealer);
      if (ordered.length === 0) return { categories: [] };
      const cats = await wrapOdoo(() => odoo.templateCategories(ordered));
      const counts = new Map<number, { id: number; name: string; count: number; company: boolean }>();
      for (const id of ordered) {
        const own = cats.get(id) ?? [];
        const inCompany = !companyId || own.some((c) => c.id === companyId);
        for (const c of own) {
          const company = c.company === true;
          if (company || inCompany) counts.set(c.id, { id: c.id, name: c.name, company, count: (counts.get(c.id)?.count ?? 0) + 1 });
        }
      }
      return { categories: [...counts.values()].sort((x, y) => x.name.localeCompare(y.name)) };
    },

    "catalog.get": async (s, p) => {
      const templateId = reqInt(p, "templateId");
      const [res, related] = await Promise.all([buildCatalog(s.dealer, { page: 1, pageSize: 1, templateId }), buildRelatedProducts(s.dealer, templateId)]);
      // Unassigned / hidden / unpublished are all the same safe 404 — never a hint that it exists.
      if (res.items.length === 0) throw new DealerError("NOT_FOUND", "Product not found");
      return { product: res.items[0], related };
    },

    "cart.get": async (s) => {
      const { quote, variants, shipping } = await quoteForCart(s.dealer);
      return { quote: await decorateQuote(quote, variants, s.dealer, shipping.label) };
    },

    "cart.setItem": async (s, p) => {
      const variantId = reqInt(p, "variantId");
      const quantity = reqInt(p, "quantity", 0, MAX_CART_QTY, "Quantity");
      const dealerId = s.dealer.id;
      if (quantity === 0) {
        await repo.deleteCartItem(dealerId, variantId);
        return dealerActions["cart.get"](s, {});
      }
      const [access, rules, cart] = await Promise.all([repo.listAccess(dealerId), repo.listRules(dealerId, { statuses: ["active"] }), repo.listCart(dealerId)]);
      const row = access.find((a) => a.odoo_variant_id === variantId && a.is_visible);
      // Assignment is re-validated on every write: a variant that isn't this dealer's is indistinguishable from one that doesn't exist.
      if (!row) throw new DealerError("NOT_FOUND", "Product not found");
      if (!row.is_orderable) throw new DealerError("VALIDATION", "This product can't be ordered right now");
      if (quantity < row.minimum_quantity) throw new DealerError("VALIDATION", `Minimum order quantity is ${row.minimum_quantity}`);
      if (quantity % row.quantity_multiple !== 0) throw new DealerError("VALIDATION", `Quantity must be a multiple of ${row.quantity_multiple}`);
      const rule = resolveActiveRule(rules, variantId, now(), quantity);
      if (!rule) throw new DealerError("VALIDATION", "Pricing for this product isn't available — it can't be ordered yet");
      if (!cart.some((c) => c.odoo_variant_id === variantId) && cart.length >= MAX_CART_LINES) throw new DealerError("VALIDATION", `A cart can hold at most ${MAX_CART_LINES} different products`);
      const info = (await variantInfoOrThrow([variantId])).get(variantId);
      if (!info || !info.purchasable) throw new DealerError("VALIDATION", "This product is currently unavailable");
      if (info.inventoryTracked && info.inStock === false) throw new DealerError("VALIDATION", "This product is out of stock");
      await repo.upsertCartItem(dealerId, variantId, quantity, rule.unit_price_paise);
      return dealerActions["cart.get"](s, {});
    },

    "cart.acknowledge": async (s) => {
      const { quote } = await quoteForCart(s.dealer);
      const prices = new Map<number, number>();
      for (const l of quote.lines) if (l.unitPricePaise !== null) prices.set(l.variantId, l.unitPricePaise);
      await repo.setCartQuotedPrices(s.dealer.id, prices);
      return dealerActions["cart.get"](s, {});
    },

    "cart.removeInvalid": async (s) => {
      const { quote } = await quoteForCart(s.dealer);
      for (const l of quote.lines) if (l.issues.some((i) => i === "not_assigned" || i === "hidden" || i === "no_price" || i === "unavailable" || i === "not_orderable" || i === "out_of_stock")) await repo.deleteCartItem(s.dealer.id, l.variantId);
      return dealerActions["cart.get"](s, {});
    },

    "cart.clear": async (s) => {
      await repo.clearCart(s.dealer.id);
      return dealerActions["cart.get"](s, {});
    },

    "orders.place": async (s, p) => {
      const dealer = s.dealer;
      if (dealer.status !== "active") throw new DealerError("DEALER_INACTIVE", "This account can't place orders right now");
      const key = reqStr(p, "idempotencyKey", 80, "Idempotency key");
      if (!validIdempotencyKey(key)) throw new DealerError("VALIDATION", "Invalid idempotency key");
      // Replay (double-click / back-button / network retry) resolves to the one real order.
      const replay = await repo.getOrderByKey(dealer.id, key);
      if (replay) return { order: orderView(replay), items: (await repo.listOrderItems(replay.id)).map(itemView), replayed: true, odooSynced: replay.status !== "pending_sync" };

      const accepted = reqStr(p, "acceptedFingerprint", 100, "Quote");
      const address = parseAddress(p.shippingAddress, true, "Delivery address");
      const poReference = optStr(p, "poReference", 60, "PO reference");
      const notes = optStr(p, "notes", 500, "Notes");
      if (dealer.purchase_method === "po_required" && !poReference) throw new DealerError("VALIDATION", "Your account requires a purchase order reference on every order");

      const { quote } = await quoteForCart(dealer);
      if (quote.lines.length === 0) throw new DealerError("VALIDATION", "Your cart is empty");
      if (!quote.canOrder) throw new DealerError("QUOTE_INVALID", "Some items in your cart can't be ordered — review your cart", { quote });
      if (quote.fingerprint !== accepted) throw new DealerError("CHECKOUT_CHANGED", "Prices or availability changed — please review the updated total", { quote });
      if (dealer.credit_limit_paise) {
        const used = await repo.sumOpenOrders(dealer.id);
        if (used + quote.totalPaise > dealer.credit_limit_paise) {
          throw new DealerError("CREDIT_LIMIT", "This order would exceed your credit limit — please contact Delite to confirm or settle earlier orders", { limitPaise: dealer.credit_limit_paise, usedPaise: used, orderPaise: quote.totalPaise });
        }
      }

      const { order, created } = await repo.insertOrder(
        {
          dealer_id: dealer.id,
          idempotency_key: key,
          status: "pending_sync",
          odoo_sale_order_id: null,
          odoo_order_name: null,
          currency: "INR",
          subtotal_paise: quote.subtotalPaise,
          tax_paise: quote.taxPaise,
          shipping_paise: quote.shippingPaise,
          total_paise: quote.totalPaise,
          shipping_address: address,
          po_reference: poReference,
          notes,
          quote_fingerprint: quote.fingerprint,
          placed_by: s.user.auth_user_id,
          retry_count: 0,
          last_sync_error: null,
          rejection_reason: null,
          tracking_carrier: null,
          tracking_ref: null,
          tracking_url: null,
          tracking_milestone: null,
          tracking_eta: null,
          tracking_note: null,
          tracking_updated_at: null,
          tracking_updated_by: null,
          payment_received_at: null,
          payment_received_by: null,
          payment_method: null,
          payment_amount_paise: null,
          payment_reference: null,
        },
        quote.lines.map((l) => ({
          odoo_template_id: l.templateId ?? 0,
          odoo_variant_id: l.variantId,
          sku: l.sku,
          product_name: l.name,
          quantity: l.quantity,
          unit_price_paise: l.unitPricePaise ?? 0,
          tax_basis: l.taxBasis ?? "exclusive",
          subtotal_paise: l.subtotalPaise,
          tax_paise: l.taxPaise,
          line_total_paise: l.totalPaise,
          price_rule_id: l.ruleId,
          price_rule_version: l.ruleVersion,
        }))
      );
      let items = await repo.listOrderItems(order.id);
      if (!created) return { order: orderView(order), items: items.map(itemView), replayed: true, odooSynced: order.status !== "pending_sync" };

      await audit({ dealerId: dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event: "order.placed", entity: "order", entityId: order.id, newValue: { orderNumber: order.order_number, totalPaise: order.total_paise, lines: items.length }, requestId: s.requestId });
      await repo.clearCart(dealer.id);
      const synced = await syncOrderToOdoo(dealer, order, items, { type: "dealer", id: s.user.auth_user_id });
      items = await repo.listOrderItems(order.id);
      if (deps.notifier) {
        try {
          await deps.notifier.orderPlaced({ dealer, order: synced, items });
        } catch {
          /* a failed email never fails an order */
        }
      }
      if (synced.status === "quotation") await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
      return { order: orderView(synced), items: items.map(itemView), replayed: false, odooSynced: synced.status !== "pending_sync" };
    },

    "orders.list": async (s, p) => {
      const { page, pageSize, offset } = pageParams(p, 20, 100);
      const status = optStr(p, "status", 20) as OrderStatus | null;
      await background(retryDue([s.dealer.id], 1));
      const { rows, total } = await repo.listOrders({ dealerId: s.dealer.id, status: status ?? undefined, offset, limit: pageSize });
      return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), rows: rows.map(orderView) };
    },

    /** Opens a Razorpay payment for a confirmed order that is waiting for its payment. The amount is the order's own total,
     * read here on the server; nothing the browser sends can change what is charged. */
    "orders.payStart": async (s, p) => {
      const order = await ownOrder(s, reqUuid(p, "id"));
      if (order.payment_received_at) throw new DealerError("CONFLICT", "This order is already paid");
      if (!paymentLocked(order)) throw new DealerError("CONFLICT", order.status === "confirmed" ? "This order has already moved ahead. Please contact Delite about its payment" : "You can pay once Delite has confirmed the order");
      const payments = deps.payments;
      if (!payments?.configured()) throw new DealerError("PAYMENT_UNAVAILABLE", "Online payment isn't available right now. Please contact Delite to pay for this order.");
      if (order.total_paise < 100) throw new DealerError("VALIDATION", "This order total is too small to pay online. Please contact Delite.");
      // One open Razorpay order per amount is enough: a dealer who closed the window and clicks again gets the same one back.
      let row = (await repo.listOnlinePayments(order.id)).find((r) => (r.status === "created" || r.status === "failed") && r.amount_paise === order.total_paise) ?? null;
      if (!row) {
        let razorpayOrderId: string;
        try {
          ({ razorpayOrderId } = await payments.createOrder({
            amountPaise: order.total_paise,
            receipt: order.order_number,
            notes: { dealer_order_id: order.id, dealer_order_number: order.order_number, dealer_id: s.dealer.id, dealer: s.dealer.display_name.slice(0, 60) },
          }));
        } catch (err) {
          console.error("[dealer-payment] could not create the Razorpay order", err instanceof Error ? err.message : err);
          throw new DealerError("PAYMENT_UNAVAILABLE", "We couldn't open the payment window. Please try again in a moment.");
        }
        row = await repo.insertOnlinePayment({ dealer_id: s.dealer.id, dealer_order_id: order.id, amount_paise: order.total_paise, razorpay_order_id: razorpayOrderId, started_by: s.user.auth_user_id });
      }
      const email = isMobileLoginEmail(s.user.email) ? null : s.user.email;
      return {
        keyId: payments.keyId(),
        razorpayOrderId: row.razorpay_order_id,
        amountPaise: row.amount_paise,
        currency: row.currency,
        orderNumber: order.order_number,
        description: `Order ${order.order_number}`,
        prefill: { name: dealerUserName(s.dealer, s.user) ?? s.dealer.contact_name ?? s.dealer.display_name, email, contact: s.user.phone ?? s.dealer.contact_phone ?? null },
      };
    },

    /** The dealer's browser reports a finished payment. Trusted only after Razorpay's signature checks out: the money itself is
     * confirmed again by the Razorpay webhook, and whichever arrives first unlocks the order. */
    "orders.payConfirm": async (s, p) => {
      const order = await ownOrder(s, reqUuid(p, "id"));
      const razorpayOrderId = reqStr(p, "razorpayOrderId", 80, "Razorpay order");
      const razorpayPaymentId = reqStr(p, "razorpayPaymentId", 80, "Razorpay payment");
      const signature = reqStr(p, "razorpaySignature", 200, "Razorpay signature");
      const payments = deps.payments;
      if (!payments?.configured()) throw new DealerError("PAYMENT_UNAVAILABLE", "Online payment isn't available right now. Please contact Delite.");
      const payment = await repo.getOnlinePaymentByRazorpayOrder(razorpayOrderId);
      // A payment started for another order or another dealer is indistinguishable from none.
      if (!payment || payment.dealer_order_id !== order.id || payment.dealer_id !== s.dealer.id) throw new DealerError("NOT_FOUND", "Payment not found");
      if (!(await payments.verifySignature({ razorpayOrderId, razorpayPaymentId, signature }))) {
        await audit({ dealerId: s.dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event: "security.denied", entity: "order", entityId: order.id, newValue: { reason: "bad_payment_signature" }, requestId: s.requestId });
        throw new DealerError("VALIDATION", "We couldn't confirm this payment yet. If money left your account, the order will update by itself within a few minutes. Otherwise please contact Delite.");
      }
      const { order: settled, duplicate } = await settlePayment(payment, { razorpayPaymentId, method: null, via: "browser", actor: { type: "dealer", id: s.user.auth_user_id }, requestId: s.requestId });
      return { paid: true, duplicate, order: orderView(settled) };
    },

    "orders.get": async (s, p) => {
      const order = await ownOrder(s, reqUuid(p, "id"));
      const { refreshed, deliveries, timeline, items } = await orderDetail(order, s.dealer.id, true, p.live !== false);
      return { order: orderView(refreshed), items, deliveries, milestone: orderMilestone(refreshed, deliveries), timeline, dealer: { legalName: s.dealer.legal_name, displayName: s.dealer.display_name, gstin: s.dealer.gstin, billingAddress: s.dealer.billing_address, paymentTerms: s.dealer.payment_terms } };
    },

    "orders.reorder": async (s, p) => {
      const order = await repo.getOrder(reqUuid(p, "id"));
      if (!order || order.dealer_id !== s.dealer.id) throw new DealerError("NOT_FOUND", "Order not found");
      const items = await repo.listOrderItems(order.id);
      const [access, rules] = await Promise.all([repo.listAccess(s.dealer.id), repo.listRules(s.dealer.id, { statuses: ["active"] })]);
      const infos = await variantInfoOrThrow(items.map((i) => i.odoo_variant_id));
      const t = now();
      const added: string[] = [];
      const skipped: { name: string; reason: string }[] = [];
      for (const item of items) {
        const row = access.find((a) => a.odoo_variant_id === item.odoo_variant_id && a.is_visible && a.is_orderable);
        const info = infos.get(item.odoo_variant_id);
        const multiple = row?.quantity_multiple ?? 1;
        const qty = row ? Math.min(MAX_CART_QTY, Math.max(row.minimum_quantity, Math.ceil(item.quantity / multiple) * multiple)) : item.quantity;
        const rule = row ? resolveActiveRule(rules, item.odoo_variant_id, t, qty) : null;
        if (!row || !rule || !info?.purchasable) {
          skipped.push({ name: item.product_name, reason: !row ? "no longer in your catalogue" : !rule ? "no current price" : "currently unavailable" });
          continue;
        }
        await repo.upsertCartItem(s.dealer.id, item.odoo_variant_id, qty, rule.unit_price_paise);
        added.push(item.product_name);
      }
      return { added, skipped };
    },

    // Spend insights (spec Phase 4): totals, monthly trend and top products from the order snapshots.
    insights: async (s, p) => {
      const days = Math.min(365, Math.max(7, Math.floor(Number(p.days) || 90)));
      const since = new Date(now().getTime() - days * 24 * 60 * 60 * 1000).toISOString();
      const items = await repo.listInsightItems(s.dealer.id, since);
      const orderIds = new Set(items.map((i) => i.order_id));
      const spend = items.reduce((sum, i) => sum + i.line_total_paise, 0);
      const byMonth = new Map<string, number>();
      const byProduct = new Map<number, { name: string; qty: number; spendPaise: number }>();
      for (const i of items) {
        const month = i.created_at.slice(0, 7);
        byMonth.set(month, (byMonth.get(month) ?? 0) + i.line_total_paise);
        const cur = byProduct.get(i.odoo_variant_id) ?? { name: i.product_name, qty: 0, spendPaise: 0 };
        cur.qty += i.quantity;
        cur.spendPaise += i.line_total_paise;
        byProduct.set(i.odoo_variant_id, cur);
      }
      return {
        days,
        orders: orderIds.size,
        spendPaise: spend,
        averageOrderPaise: orderIds.size ? Math.round(spend / orderIds.size) : 0,
        monthly: [...byMonth.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([month, paise]) => ({ month, spendPaise: paise })),
        topProducts: [...byProduct.values()].sort((x, y) => y.spendPaise - x.spendPaise).slice(0, 5),
      };
    },

    "support.list": async (s) => {
      const { rows } = await repo.listSupportRequests({ dealerId: s.dealer.id, offset: 0, limit: 50 });
      return { requests: rows.map(supportView) };
    },

    "support.create": async (s, p) => {
      const category = oneOf(reqStr(p, "category", 20, "Problem type"), SUPPORT_CATEGORIES, "Problem type");
      const priority = oneOf(reqStr(p, "priority", 10, "Priority"), SUPPORT_PRIORITIES, "Priority");
      const subject = reqStr(p, "subject", 120, "Subject").trim();
      const description = reqStr(p, "description", 4000, "Description").trim();
      if (subject.length < 5) throw new DealerError("VALIDATION", "Subject needs at least 5 characters");
      if (description.length < 20) throw new DealerError("VALIDATION", "Please describe the problem in at least 20 characters");
      const open = await repo.listSupportRequests({ dealerId: s.dealer.id, status: "unresolved", offset: 0, limit: 1 });
      if (open.total >= MAX_OPEN_SUPPORT) throw new DealerError("CONFLICT", `You already have ${MAX_OPEN_SUPPORT} requests waiting. Please call us instead.`);
      const contact = userContact(s.user);
      const request = await repo.insertSupportRequest({ dealer_id: s.dealer.id, created_by: s.user.auth_user_id, contact: contact.email ?? contact.phone ?? s.dealer.contact_email, category, priority, subject, description, order_number: optStr(p, "orderNumber", 40, "Order number") });
      await audit({ dealerId: s.dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event: "support.request_created", entity: "support_request", entityId: request.id, newValue: { category, priority, subject }, requestId: s.requestId });
      await deps.notifier?.supportRequested({ dealer: s.dealer, request }).catch(() => {});
      await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
      return { request: supportView(request) };
    },

    "team.list": async (s) => {
      const users = await repo.listDealerUsers(s.dealer.id);
      // canManage / role: only for the older published website; remove after the next publish.
      return { canManage: false, users: users.map((u) => ({ id: u.id, name: dealerUserName(s.dealer, u), ...userContact(u), status: u.status, lastLoginAt: u.last_login_at, isYou: u.id === s.user.id })) };
    },

    "account.get": async (s) => ({
      dealer: { legalName: s.dealer.legal_name, displayName: s.dealer.display_name, code: s.dealer.dealer_code, gstin: s.dealer.gstin, contactName: s.dealer.contact_name, contactEmail: s.dealer.contact_email, contactPhone: s.dealer.contact_phone, billingAddress: s.dealer.billing_address, shippingAddress: s.dealer.shipping_address, paymentTerms: s.dealer.payment_terms, purchaseMethod: s.dealer.purchase_method },
      role: "owner", // older website only: it hides the edit form from anyone else
    }),

    // Only ever the signed-in person's own name.
    "account.setName": async (s, p) => renameUser(s.user, reqStr(p, "name", 120, "Name"), "dealer", s.user.auth_user_id, s.requestId),

    "account.updateOrderSounds": async (s, p) => {
      if (typeof p.enabled !== "boolean") throw new DealerError("VALIDATION", "Choose whether order sounds are enabled");
      const updated = await repo.updateDealerUser(s.user.id, { order_sounds_enabled: p.enabled });
      await audit({ dealerId: s.dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event: "account.order_sounds_updated", entity: "dealer_user", entityId: s.user.id, oldValue: { enabled: s.user.order_sounds_enabled !== false }, newValue: { enabled: updated.order_sounds_enabled !== false }, requestId: s.requestId });
      return { orderSoundsEnabled: updated.order_sounds_enabled !== false };
    },

    "account.update": async (s, p) => {
      // Dealers may change contact + delivery details only — legal name, GSTIN and billing address are Delite-managed.
      const patch: Partial<DealerRow> = {};
      if ("contactName" in p) patch.contact_name = optStr(p, "contactName", 120);
      if ("contactPhone" in p) patch.contact_phone = optPhone(p, "contactPhone");
      if ("shippingAddress" in p) patch.shipping_address = parseAddress(p.shippingAddress, false, "Delivery address");
      const updated = await repo.updateDealer(s.dealer.id, patch);
      await audit({ dealerId: s.dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event: "account.updated", entity: "dealer", entityId: s.dealer.id, oldValue: pick(s.dealer, Object.keys(patch)), newValue: pick(updated, Object.keys(patch)), requestId: s.requestId });
      return dealerActions["account.get"]({ ...s, dealer: updated }, {});
    },
  };

  // ------------------------------------------------------------------------------------------
  // dispatch + session
  // ------------------------------------------------------------------------------------------

  async function scopeFor(actor: AdminActor): Promise<{ caps: Capability[]; scope: AdminScope }> {
    const base = ROLE_CAPABILITIES[actor.role] ?? [];
    if (actor.role !== "dealer_manager") return { caps: base, scope: { all: true, dealerIds: [], pricing: base.includes("pricing.manage") } };
    // A dealer manager has no power until an owner grants it: the grant says WHICH dealers and whether
    // they may also change prices (spec §2: "authorized dealers only", pricing "only if explicitly granted").
    const grant = await repo.getAdminGrant(actor.id);
    if (!grant) throw new DealerError("FORBIDDEN", "No dealers have been assigned to you yet — ask an owner to grant access");
    const caps: Capability[] = grant.can_manage_pricing ? [...base, "pricing.manage"] : base;
    return { caps, scope: { all: grant.dealer_ids === null, dealerIds: grant.dealer_ids ?? [], pricing: grant.can_manage_pricing } };
  }

  return {
    async callAdmin(actor, action, payload) {
      const handler = admin[action];
      const cap = adminCaps[action];
      if (!handler || !cap) throw new DealerError("NOT_FOUND", "Unknown action");
      const { caps, scope } = await scopeFor(actor);
      if (!caps.includes(cap)) throw new DealerError("FORBIDDEN", "You don't have permission to do that");
      const p = asPayload(payload);
      const scoped: AdminActor = { ...actor, scope };
      const targetRaw = ID_IS_DEALER.has(action) ? p.id : p.dealerId;
      if (typeof targetRaw === "string" && !inScope(scoped, targetRaw)) throw new DealerError("NOT_FOUND", "Dealer not found");
      const result = await handler(scoped, p);
      if (CHANGES_DEALER_VIEW.has(action)) {
        const ids: unknown[] = action === "dealers.bulkSuspend" && Array.isArray(p.ids) ? p.ids.slice(0, 100) : [targetRaw];
        await background(Promise.all(ids.filter((id): id is string => typeof id === "string" && inScope(scoped, id)).map((id) => notifyRealtime(`dealer-orders:${id}`, "portal_updated", {}))));
      }
      return result;
    },

    async callDealer(session, action, payload) {
      const handler = dealerActions[action];
      if (!handler) throw new DealerError("NOT_FOUND", "Unknown action");
      const p = asPayload(payload);
      // A dealer's own address only serves that dealer: a sign-in from another dealer is refused (the
      // identity still comes from the session; this just stops cross-portal use). The shared address sends none.
      if (typeof p.portalSlug === "string" && p.portalSlug && p.portalSlug !== session.dealer.portal_slug) {
        await audit({ dealerId: session.dealer.id, actorType: "dealer", actorId: session.user.auth_user_id, event: "security.denied", entity: "dealer_portal", newValue: { reason: "wrong_portal", portal: p.portalSlug }, requestId: session.requestId });
        throw new DealerError("FORBIDDEN", "This account belongs to a different dealer portal. Please use your own portal address.");
      }
      // The payload is parsed but any `dealerId` the caller sends is simply never read.
      return handler(session, p);
    },

    findAccount: (authUserId) => repo.getDealerAccount(authUserId),

    async resolveSession(authUserId, requestId, tokenIssuedAtSec, account) {
      const found = account?.user?.auth_user_id === authUserId ? account : await repo.getDealerAccount(authUserId);
      const user = found.user;
      if (!user || user.status === "disabled") {
        await audit({ dealerId: user?.dealer_id ?? null, actorType: "dealer", actorId: authUserId, event: "security.denied", entity: "dealer_session", newValue: { reason: user ? "user_disabled" : "not_a_dealer_user" }, requestId });
        throw new DealerError("FORBIDDEN", user ? "Your access to this portal has ended. Please contact Delite." : "This account doesn't have dealer access");
      }
      let dealer = found.dealer ?? (await mustDealer(user.dealer_id));
      if (dealer.status === "suspended" || dealer.status === "archived") throw new DealerError("DEALER_INACTIVE", dealer.status === "suspended" ? "This dealer account is suspended. Please contact Delite." : "This dealer account is closed.");
      if (dealer.status === "draft") throw new DealerError("FORBIDDEN", "This dealer account isn't active yet");
      // Real session revocation: a token issued before the revoke time is refused outright.
      if (user.sessions_revoked_before && tokenIssuedAtSec !== undefined && tokenIssuedAtSec * 1000 < Date.parse(user.sessions_revoked_before)) {
        throw new DealerError("UNAUTHENTICATED", "Your session has ended — please sign in again");
      }
      const t = now().toISOString();
      let current = user;
      if (user.status === "invited" || dealer.status === "invited") {
        // The portal sends several requests at once on first sign-in, so only the one that actually
        // changes the status writes the activity entry.
        const wasLive = dealer.status === "active";
        const joined = user.status === "invited" ? await repo.activateDealerUser(user.id, t) : null;
        current = joined ?? { ...user, status: "active", last_login_at: t };
        const opened = wasLive ? null : await repo.activateDealer(dealer.id);
        if (!wasLive) dealer = opened ?? (await mustDealer(dealer.id));
        if (opened) await audit({ dealerId: dealer.id, actorType: "dealer", actorId: authUserId, event: "dealer.activated", entity: "dealer", entityId: dealer.id, requestId });
        else if (joined && wasLive) await audit({ dealerId: dealer.id, actorType: "dealer", actorId: authUserId, event: "team.user_activated", entity: "dealer_user", entityId: authUserId, requestId });
      } else if (!user.last_login_at || Date.parse(t) - Date.parse(user.last_login_at) > 5 * 60 * 1000) {
        current = { ...user, last_login_at: t };
        await background(repo.updateDealerUser(user.id, { last_login_at: t }));
      }
      return { dealer, user: current, requestId };
    },

    async recordDenied({ actorId, reason, requestId }) {
      await audit({ dealerId: null, actorType: "dealer", actorId, event: "security.denied", entity: "dealer_session", newValue: { reason }, requestId });
    },

    async settleOnlinePayment({ razorpayOrderId, razorpayPaymentId, amountPaise, method }) {
      const payment = await repo.getOnlinePaymentByRazorpayOrder(razorpayOrderId);
      if (!payment) return { found: false };
      // What Razorpay captured must be what we asked for. Anything else is never applied: an admin looks at it.
      if (amountPaise !== null && amountPaise !== payment.amount_paise) {
        await audit({ dealerId: payment.dealer_id, actorType: "system", actorId: null, event: "order.payment_amount_mismatch", entity: "order", entityId: payment.dealer_order_id, newValue: { expectedPaise: payment.amount_paise, receivedPaise: amountPaise, paymentId: razorpayPaymentId } });
        await notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
        return { found: true, settled: false, mismatch: true };
      }
      const { duplicate } = await settlePayment(payment, { razorpayPaymentId, method, via: "webhook", actor: { type: "system", id: null } });
      return { found: true, settled: !duplicate, duplicate };
    },

    async failOnlinePayment({ razorpayOrderId, reason }) {
      const payment = await repo.getOnlinePaymentByRazorpayOrder(razorpayOrderId);
      if (!payment) return { found: false };
      // Only the first failure of an open attempt is written down; a later success still turns it into "paid".
      const failed = await repo.updateOnlinePaymentIf(payment.id, ["created"], { status: "failed", failure_reason: (reason ?? "Payment failed").slice(0, 200) });
      if (failed) await audit({ dealerId: payment.dealer_id, actorType: "system", actorId: null, event: "order.payment_failed", entity: "order", entityId: payment.dealer_order_id, newValue: { amountPaise: payment.amount_paise, reason: failed.failure_reason } });
      return { found: true };
    },

    async emailForMobile(rawPhone) {
      const phone = normalizeMobile(rawPhone);
      const user = phone ? await repo.getDealerUserByPhone(phone) : null;
      return user && user.status !== "disabled" ? user.email : null;
    },

    async publicBrand(rawSlug) {
      let slug: string | null;
      try {
        slug = parsePortalSlug(rawSlug);
      } catch {
        return null;
      }
      if (!slug) return null;
      const dealer = await repo.getDealerBySlug(slug);
      // Only live accounts have a landing page; drafts, suspended and closed ones look exactly like "no such portal".
      if (!dealer || (dealer.status !== "invited" && dealer.status !== "active")) return null;
      const b = await repo.getBranding(dealer.id);
      return { slug, displayName: dealer.display_name, logoPath: b?.logo_path ?? null, coverPath: b?.cover_path ?? null, accentColor: b?.accent_color ?? "#10148F", tagline: b?.tagline ?? null, welcomeText: b?.welcome_text ?? null };
    },
  };
}

interface ImportRow {
  line: number;
  sku: string;
  status: "ok" | "error";
  errors: string[];
  productName: string | null;
  /** The product's own SKU (the file's SKU cell is often empty). */
  productSku: string | null;
  /** The catalogue's public reference price, as in the template's "Public ref." column. */
  publicPricePaise: number | null;
  variantId: number | null;
  assigned: boolean;
  currentPricePaise: number | null;
  newPricePaise: number | null;
  taxBasis: "exclusive" | "inclusive" | null;
  tierQty: number;
  minQty: number | null;
  qtyMultiple: number | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  visible: boolean | null;
  /** Whether the commit saves a draft price for this row. */
  priceChanged: boolean;
  changes: string[];
  /** Changed in the import preview before this check. */
  edited: boolean;
  action: "create" | "update" | "unchanged" | "error";
}

function pick(obj: object, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = (obj as Record<string, unknown>)[k];
  return out;
}

export type { Address };
