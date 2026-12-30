// supabase/functions/_shared/dealer/deps.ts
//
// Wires the dealer engine to the real world for the Edge Functions: Postgres repo, Odoo port,
// Supabase-Auth invites and Resend notifications — plus the shared HTTP plumbing (CORS allow-list,
// structured errors, request ids, a best-effort per-isolate rate limiter). Deno-only.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { getOdooConfig } from "../odoo/client.ts";
import { sendEmail } from "../email/index.ts";
import { DealerError } from "./errors.ts";
import { OdooDealerPort } from "./odooPort.ts";
import { RazorpayDealerPayments } from "./razorpayPort.ts";
import { isAllowedOrigin } from "./origins.ts";
import { SupabaseDealerRepo } from "./supabaseRepo.ts";
import type { AuthPort, EngineDeps, NotifierPort, OdooPort, PhotoPort, RealtimePort } from "./ports.ts";
import type { ProductRequestRow, SupportRequestRow } from "./types.ts";
import type { DealerRow, OrderItemRow, OrderRow } from "./types.ts";
import { parseConnectedSites, portalLinkBase, type PortalSite } from "./portalAddress.ts";

const PORTAL_URL = (): string => (Deno.env.get("DEALER_PORTAL_URL") ?? "https://dealers.deliteauto.com").replace(/\/$/, "");
const connectedSites = () => parseConnectedSites(Deno.env.get("DEALER_NAMED_SITES"));
/** A dealer with its own address gets invite/reset links on it, once that site is listed in DEALER_NAMED_SITES. */
const portalUrlFor = (slug?: string | null, site?: PortalSite): string => portalLinkBase({ slug, site }, connectedSites(), PORTAL_URL());

class UnconfiguredOdoo implements OdooPort {
  private fail(): never {
    throw new Error("Odoo is not configured");
  }
  getVariantInfo = async () => this.fail();
  searchProducts = async () => this.fail();
  templateCategories = async () => this.fail();
  findVariantsBySku = async () => this.fail();
  ensurePartner = async () => this.fail();
  createQuotation = async () => this.fail();
  getOrderStates = async () => this.fail();
  confirmOrder = async () => this.fail();
  cancelOrder = async () => this.fail();
  getDelivery = async () => null;
  productOptions = async () => this.fail();
  createProduct = async () => this.fail();
  productStates = async () => this.fail();
  websiteProducts = async () => this.fail();
  setProductState = async () => this.fail();
  openOrderCount = async () => this.fail();
}

class SupabaseInviteAuth implements AuthPort {
  db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }
  async inviteDealerUser(email: string, meta: { dealerCode: string; displayName: string; portalSlug?: string | null; portalSite?: PortalSite }) {
    const redirectTo = `${portalUrlFor(meta.portalSlug, meta.portalSite)}/invite/accept`;
    const invited = await this.db.auth.admin.inviteUserByEmail(email, { redirectTo, data: { full_name: meta.displayName, dealer_code: meta.dealerCode } });
    if (!invited.error && invited.data.user) return { authUserId: invited.data.user.id, existing: false };

    // Already has an account (e.g. a consumer sign-up with the same email): reuse it and send a
    // single-use password-setup link instead of a second account.
    if (/already|registered|exists/i.test(invited.error?.message ?? "")) {
      for (let page = 1; page <= 25; page++) {
        const list = await this.db.auth.admin.listUsers({ page, perPage: 200 });
        if (list.error) break;
        const found = list.data.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
        if (found) {
          await this.db.auth.resetPasswordForEmail(email, { redirectTo });
          return { authUserId: found.id, existing: true };
        }
        if (list.data.users.length < 200) break;
      }
    }
    console.error("[dealer-auth] invite failed:", invited.error?.message);
    throw new DealerError("VALIDATION", "Couldn't send the invite — check the owner email address and try again");
  }

  async createMobileLogin(email: string, meta: { dealerCode: string; displayName: string; mobile: string }) {
    // No password: the user sets their own through a one-time link.
    const created = await this.db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: meta.displayName, dealer_code: meta.dealerCode, mobile: meta.mobile } });
    if (!created.error && created.data.user) return { authUserId: created.data.user.id };
    // Never take over an account that already exists.
    if (/already|registered|exists/i.test(created.error?.message ?? "")) throw new DealerError("CONFLICT", "This mobile number already has an account. Contact support to free it.");
    console.error("[dealer-auth] mobile login failed:", created.error?.message);
    throw new DealerError("VALIDATION", "Couldn't add this user - please try again");
  }

  async sendPasswordReset(email: string, portalSlug?: string | null, portalSite?: PortalSite) {
    const { error } = await this.db.auth.resetPasswordForEmail(email, { redirectTo: `${portalUrlFor(portalSlug, portalSite)}/reset-password` });
    if (error) {
      console.error("[dealer-auth] reset failed:", error.message);
      throw new DealerError("VALIDATION", "Couldn't send the reset email — please try again shortly");
    }
  }

  async createAccessLink(authUserId: string, portalSlug?: string | null, portalSite?: PortalSite) {
    // A one-use token, without Supabase emailing it. The link carries only the token hash, which the
    // portal exchanges in the browser, so a chat app previewing the link cannot use it up.
    const found = await this.db.auth.admin.getUserById(authUserId);
    const email = found.data.user?.email;
    if (found.error || !email) {
      console.error("[dealer-auth] WhatsApp setup link user lookup failed:", found.error?.message ?? "missing email");
      throw new DealerError("VALIDATION", "Couldn't create an access link for this user");
    }
    const redirectTo = `${portalUrlFor(portalSlug, portalSite)}/reset-password`;
    const generated = await this.db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } });
    const tokenHash = generated.data.properties?.hashed_token;
    if (generated.error || !tokenHash) {
      console.error("[dealer-auth] WhatsApp setup token generation failed:", generated.error?.message ?? "missing hashed token");
      throw new DealerError("VALIDATION", "Couldn't create an access link for this user — please try again");
    }
    return { tokenHash, url: `${redirectTo}?type=recovery&token_hash=${encodeURIComponent(tokenHash)}` };
  }

  async updateDealerIdentity(authUserId: string, email: string, mobile: string | null) {
    const found = await this.db.auth.admin.getUserById(authUserId);
    if (found.error || !found.data.user) {
      console.error("[dealer-auth] dealer identity lookup failed:", found.error?.message ?? "missing user");
      throw new DealerError("NOT_FOUND", "Dealer login account could not be found");
    }
    const { error } = await this.db.auth.admin.updateUserById(authUserId, {
      email,
      email_confirm: true,
      user_metadata: { ...found.data.user.user_metadata, mobile },
    });
    if (error) {
      if (/already|registered|exists|duplicate/i.test(error.message)) throw new DealerError("CONFLICT", "That email is already used by another account");
      console.error("[dealer-auth] dealer identity update failed:", error.message);
      throw new DealerError("VALIDATION", "Couldn't update this user's sign-in details");
    }
  }

  async revokeSessions(authUserIds: string[]) {
    // Deletes the users' sessions + refresh tokens (service-role-only SQL function), so a stolen or
    // lingering token can't be refreshed; the dealer-portal function also rejects pre-revoke tokens.
    const { error } = await this.db.rpc("dealer_revoke_sessions", { p_user_ids: authUserIds });
    if (error) {
      console.error("[dealer-auth] revoke failed:", error.message);
      throw new DealerError("VALIDATION", "Couldn't revoke the sessions — please try again");
    }
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

class ResendNotifier implements NotifierPort {
  whatsappConfigured(purpose: "invite" | "reset"): boolean {
    return !!Deno.env.get("WHATSAPP_ACCESS_TOKEN")
      && !!Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")
      && !!Deno.env.get(purpose === "invite" ? "WHATSAPP_DEALER_INVITE_TEMPLATE" : "WHATSAPP_DEALER_RESET_TEMPLATE")
      && !!Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE")
      && !!Deno.env.get("WHATSAPP_GRAPH_API_VERSION");
  }

  async sendWhatsAppAccess({ phone, contactName, dealerName, purpose, tokenHash }: { phone: string; contactName: string; dealerName: string; purpose: "invite" | "reset"; tokenHash: string }) {
    const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
    const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
    const version = Deno.env.get("WHATSAPP_GRAPH_API_VERSION");
    const language = Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE");
    const template = Deno.env.get(purpose === "invite" ? "WHATSAPP_DEALER_INVITE_TEMPLATE" : "WHATSAPP_DEALER_RESET_TEMPLATE");
    if (!token || !phoneNumberId || !version || !language || !template) {
      throw new DealerError("VALIDATION", "WhatsApp Business sending is not configured yet");
    }
    if (!/^v\d+\.\d+$/.test(version)) throw new DealerError("VALIDATION", "WhatsApp Graph API version is not configured correctly");
    const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phone.replace(/\D/g, ""),
        type: "template",
        template: {
          name: template,
          language: { code: language },
          components: [
            { type: "body", parameters: [{ type: "text", text: contactName }, { type: "text", text: dealerName }] },
            { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: tokenHash }] },
          ],
        },
      }),
    });
    if (!response.ok) {
      // Do not log the response body: providers may echo request details, including the CTA token.
      console.error("[dealer-whatsapp] template send failed with status", response.status);
      throw new DealerError("VALIDATION", "WhatsApp could not accept this message. Check the number and approved template configuration.");
    }
  }

  async supportRequested({ dealer, request }: { dealer: DealerRow; request: SupportRequestRow }) {
    // This dealer's own Delite contact, otherwise the shared inbox.
    const to = dealer.support_email ?? Deno.env.get("CONTACT_NOTIFICATION_EMAIL");
    if (!to) return;
    await sendEmail({
      idempotencyKey: `dealer-support-${request.id}`,
      emailType: "dealer_support_requested",
      to,
      subject: `[${request.priority.toUpperCase()}] Dealer support SUP-${request.request_number}: ${request.subject}`,
      html: `<p><strong>${esc(dealer.display_name)}</strong> (${esc(dealer.dealer_code)}) raised a ${esc(request.priority)} priority ${esc(request.category)} request.</p><p><strong>${esc(request.subject)}</strong></p><p style="white-space:pre-line">${esc(request.description)}</p><p>Order: ${esc(request.order_number ?? "-")}<br>Reply to: ${esc(request.contact)}</p>`,
    });
  }

  async supportAnswered({ dealer, request }: { dealer: DealerRow; request: SupportRequestRow }) {
    // Mobile-only users have no inbox; the account's contact email gets it instead.
    const to = request.contact.includes("@") ? request.contact : dealer.contact_email;
    await sendEmail({
      idempotencyKey: `dealer-support-${request.id}-${request.updated_at}`,
      emailType: "dealer_support_answered",
      to,
      subject: `Support request SUP-${request.request_number} ${request.status === "resolved" ? "resolved" : "updated"} — Delite Auto`,
      html: `<p>Hello,</p><p>Your request <strong>${esc(request.subject)}</strong> is now <strong>${esc(request.status.replace("_", " "))}</strong>.</p>${request.reply ? `<p style="white-space:pre-line">${esc(request.reply)}</p>` : ""}`,
    });
  }

  async productSubmitted({ dealer, request }: { dealer: DealerRow; request: ProductRequestRow }) {
    const to = dealer.support_email ?? Deno.env.get("CONTACT_NOTIFICATION_EMAIL");
    if (!to) return;
    await sendEmail({
      idempotencyKey: `dealer-product-${request.id}-${request.updated_at}`,
      emailType: "dealer_product_submitted",
      to,
      subject: `Dealer product waiting for approval: ${request.name}`,
      html: `<p><strong>${esc(dealer.display_name)}</strong> (${esc(dealer.dealer_code)}) wants to sell <strong>${esc(request.name)}</strong> on Delite.</p><p>Open Dealers, then Product requests, in the admin panel to approve or reject it.</p>`,
    });
  }

  async productRemovalAsked({ dealer, request }: { dealer: DealerRow; request: ProductRequestRow }) {
    const to = dealer.support_email ?? Deno.env.get("CONTACT_NOTIFICATION_EMAIL");
    if (!to) return;
    await sendEmail({
      idempotencyKey: `dealer-product-${request.id}-${request.updated_at}`,
      emailType: "dealer_product_removal",
      to,
      subject: `Dealer asks to remove a product: ${request.name}`,
      html: `<p><strong>${esc(dealer.display_name)}</strong> (${esc(dealer.dealer_code)}) asks to take <strong>${esc(request.name)}</strong> off Delite.</p><p style="white-space:pre-line">${esc(request.removal_reason ?? "")}</p><p>It stays on the website until you answer under Dealers, then Product requests, in the admin panel.</p>`,
    });
  }

  async productDecision({ dealer, request, outcome }: { dealer: DealerRow; request: ProductRequestRow; outcome: string }) {
    await sendEmail({
      idempotencyKey: `dealer-product-${request.id}-${request.updated_at}`,
      emailType: "dealer_product_decision",
      to: dealer.contact_email,
      subject: `Your product was ${outcome}: ${request.name}`,
      html: `<p>Hello ${esc(dealer.contact_name ?? dealer.display_name)},</p><p>Your product <strong>${esc(request.name)}</strong> was ${outcome}.</p>${request.admin_note ? `<p style="white-space:pre-line">${esc(request.admin_note)}</p>` : ""}<p>You can see it under My Products in your dealer portal.</p>`,
    });
  }

  async orderPlaced(args: { dealer: DealerRow; order: OrderRow; items: OrderItemRow[] }) {
    const { dealer, order, items } = args;
    const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
    const rows = items.map((i) => `<tr><td>${esc(i.product_name)}</td><td align="right">${i.quantity}</td><td align="right">${inr(i.unit_price_paise)}</td><td align="right">${inr(i.line_total_paise)}</td></tr>`).join("");
    await sendEmail({
      idempotencyKey: `dealer-order-${order.id}`,
      emailType: "dealer_order_placed",
      to: dealer.contact_email,
      subject: `Order ${order.order_number} received — Delite Auto`,
      html: `<p>Hello ${esc(dealer.contact_name ?? dealer.display_name)},</p><p>We've received your order <strong>${esc(order.order_number)}</strong>. Our team will confirm it shortly.</p><table cellpadding="6" style="border-collapse:collapse"><tr><th align="left">Product</th><th>Qty</th><th>Price</th><th>Total</th></tr>${rows}</table><p><strong>Total: ${inr(order.total_paise)}</strong></p>`,
    });
  }

  async orderDecision(args: { dealer: DealerRow; order: OrderRow; decision: "accepted" | "rejected"; reason?: string | null }) {
    const { dealer, order, decision, reason } = args;
    const accepted = decision === "accepted";
    await sendEmail({
      idempotencyKey: `dealer-order-${decision}-${order.id}`,
      emailType: accepted ? "dealer_order_accepted" : "dealer_order_rejected",
      to: dealer.contact_email,
      subject: accepted ? `Order ${order.order_number} confirmed — Delite Auto` : `Order ${order.order_number} could not be processed — Delite Auto`,
      html: accepted
        ? `<p>Hello ${esc(dealer.contact_name ?? dealer.display_name)},</p><p>Your order <strong>${esc(order.order_number)}</strong> has been confirmed and is being processed.</p>`
        : `<p>Hello ${esc(dealer.contact_name ?? dealer.display_name)},</p><p>We're sorry — your order <strong>${esc(order.order_number)}</strong> could not be processed${reason ? `: ${esc(reason)}` : "."}</p><p>Please contact us if you have any questions.</p>`,
    });
  }
}

/** Publishes a "something changed" signal over a Supabase Realtime broadcast channel — never the
 * actual order/dealer data (see RealtimePort). Uses supabase-js's REST-backed broadcast send, so
 * no long-lived WebSocket is held open in the Edge Function. Requires a `realtime.messages` RLS
 * policy authorizing the topic before a browser can subscribe to it (private channel) — see the
 * `dealer_portal_order_decisions_realtime` migration and Documentations MD/dealer-order-tracking.md
 * for what's still required live. Best-effort: never throws. */
class SupabaseRealtime implements RealtimePort {
  db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }
  async publish(channel: string, event: string, payload: Record<string, unknown>) {
    const ch = this.db.channel(channel, { config: { private: true } });
    try {
      await ch.send({ type: "broadcast", event, payload });
    } catch (err) {
      console.error("[dealer-realtime] publish failed (non-fatal)", channel, event, err instanceof Error ? err.message : err);
    } finally {
      try {
        await this.db.removeChannel(ch);
      } catch {
        /* best-effort cleanup only */
      }
    }
  }
}

const PHOTO_BUCKET = "dealer-product-photos";

class SupabasePhotos implements PhotoPort {
  db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }
  async save(path: string, bytes: Uint8Array, mime: string) {
    const { error } = await this.db.storage.from(PHOTO_BUCKET).upload(path, bytes, { contentType: mime });
    if (error) {
      console.error("[dealer-photos] upload failed:", error.message);
      throw new DealerError("VALIDATION", "The photo could not be saved. Please try again");
    }
  }
  async urls(paths: string[]) {
    const { data, error } = await this.db.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
    if (error) throw new Error(error.message);
    return new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
  }
  async readBase64(path: string) {
    const { data, error } = await this.db.storage.from(PHOTO_BUCKET).download(path);
    if (error || !data) throw new Error("A photo of this product could not be read");
    const bytes = new Uint8Array(await data.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }
  async remove(paths: string[]) {
    const { error } = await this.db.storage.from(PHOTO_BUCKET).remove(paths);
    if (error) throw new Error(error.message);
  }
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

export function buildDeps(db: SupabaseClient): EngineDeps {
  const odooConfig = getOdooConfig();
  return {
    repo: new SupabaseDealerRepo(db),
    odoo: odooConfig ? new OdooDealerPort(odooConfig, Deno.env.get("SUPABASE_URL") ?? "") : new UnconfiguredOdoo(),
    auth: new SupabaseInviteAuth(db),
    notifier: new ResendNotifier(),
    payments: new RazorpayDealerPayments(),
    realtime: new SupabaseRealtime(db),
    photos: new SupabasePhotos(db),
    connectedSites: connectedSites(),
  };
}

// ---- HTTP plumbing -----------------------------------------------------------------------------

function extraOrigins(): string[] {
  return (Deno.env.get("DEALER_ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "7200",
    Vary: "Origin",
  };
  // Explicit allow-list — never `*` (dealer responses carry contract pricing).
  if (origin && isAllowedOrigin(origin, extraOrigins())) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

export function jsonResponse(req: Request, body: unknown, status = 200, requestId?: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", ...(requestId ? { "x-request-id": requestId } : {}), ...corsHeaders(req), ...extra },
  });
}

/** Re-wraps a Response from a shared helper (e.g. requireAdmin) with this function's CORS/no-store headers. */
export async function withHeaders(req: Request, res: Response, requestId: string): Promise<Response> {
  const text = await res.text();
  return new Response(text, { status: res.status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", "x-request-id": requestId, ...corsHeaders(req) } });
}

export function errorResponse(req: Request, err: unknown, requestId: string): Response {
  if (err instanceof DealerError) {
    return jsonResponse(req, { error: { code: err.code, message: err.message, details: err.details } }, err.status, requestId);
  }
  console.error(`[dealer-fn] ${requestId}`, err instanceof Error ? err.stack ?? err.message : err);
  return jsonResponse(req, { error: { code: "INTERNAL", message: "Something went wrong — please try again" } }, 500, requestId);
}

const buckets = new Map<string, { count: number; resetAt: number }>();

/** Best-effort fixed-window limiter — per warm isolate, so it throttles bursts and runaway
 * clients, not a distributed attacker (that needs an edge/WAF rule; see the docs). */
export function rateLimit(key: string, limit: number, windowMs = 60_000): void {
  const nowMs = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= nowMs) {
    buckets.set(key, { count: 1, resetAt: nowMs + windowMs });
    if (buckets.size > 5000) for (const [k, v] of buckets) if (v.resetAt <= nowMs) buckets.delete(k);
    return;
  }
  bucket.count++;
  if (bucket.count > limit) throw new DealerError("RATE_LIMITED", "Too many requests — please slow down and try again in a moment");
}

export async function readJsonBody(req: Request, maxBytes = 1_600_000): Promise<{ action: string; payload: unknown }> {
  const text = await req.text();
  if (text.length > maxBytes) throw new DealerError("VALIDATION", "Request is too large");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new DealerError("VALIDATION", "Invalid request body");
  }
  const obj = (parsed && typeof parsed === "object" ? parsed : {}) as { action?: unknown; payload?: unknown };
  if (typeof obj.action !== "string" || obj.action.length > 60) throw new DealerError("VALIDATION", "Missing action");
  return { action: obj.action, payload: obj.payload ?? {} };
}
