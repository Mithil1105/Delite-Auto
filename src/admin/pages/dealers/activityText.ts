// Turns a dealer audit entry into plain sentences for the Activity tab.
import { MILESTONE_LABELS } from "../../../dealer/lib/dealerApi";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_PRIORITY, SUPPORT_STATUS } from "../../../dealer/lib/support";
import { money } from "../../../dealer/ui";
import type { ActivityLookups, AuditEntry } from "./adminDealerApi";

/** A detail about one product, shown with its picture. */
export interface ProductLine {
  variantId: number;
  /** Missing when Odoo no longer knows the product; the row then has no picture. */
  templateId?: number;
  name: string;
  note: string;
}

export type ActivityLine = string | ProductLine;

export interface ActivityText {
  title: string;
  details: ActivityLine[];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);

const FIELD_LABELS: Record<string, string> = {
  legal_name: "Legal name",
  display_name: "Display name",
  contact_name: "Contact person",
  contact_email: "Contact email",
  contact_phone: "Contact phone",
  gstin: "GSTIN",
  billing_address: "Billing address",
  shipping_address: "Shipping address",
  purchase_method: "Purchase method",
  shipping_policy: "Shipping policy",
  flat_shipping_paise: "Flat shipping charge",
  payment_terms: "Payment terms",
  credit_limit_paise: "Credit limit",
  portal_slug: "Portal address",
  portal_site: "Portal website",
  linked_odoo_partner_id: "Odoo customer",
  support_name: "Support contact name",
  support_email: "Support email",
  support_phone: "Support phone",
  logo_path: "Logo",
  cover_path: "Cover image",
  accent_color: "Accent colour",
  tagline: "Tagline",
  welcome_text: "Welcome message",
  show_public_price: "Show public price",
};

const STATUS_WORDS: Record<string, string> = {
  submitted: "Submitted",
  quotation: "Awaiting decision",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

const humanise = (text: string) => {
  const spaced = text.replace(/[._]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

const day = (v: unknown) => new Date(String(v)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const plural = (n: unknown, word: string) => `${Number(n ?? 0)} ${word}${Number(n) === 1 ? "" : "s"}`;

function show(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "not set";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (key.endsWith("_paise")) return money(Number(v));
  if (key.endsWith("_path")) return "image uploaded";
  if (key === "purchase_method") return v === "po_required" ? "Purchase order required" : "Order request";
  if (key === "shipping_policy") return v === "free" ? "Free" : v === "flat" ? "Flat charge" : "As agreed";
  if (typeof v === "object") return Object.values(v as Obj).filter(Boolean).join(", ") || "not set";
  return String(v);
}

/** "Label: old → new" for each field that actually changed. */
function changes(before: Obj, after: Obj, labels: Record<string, string> = FIELD_LABELS, format = show): string[] {
  return Object.keys(after)
    .filter((k) => format(k, before[k]) !== format(k, after[k]))
    .map((k) => {
      const label = labels[k] ?? humanise(k);
      // An image path says nothing to a reader, only that the picture changed.
      if (k.endsWith("_path")) return `${label} ${after[k] ? "changed" : "removed"}`;
      return `${label}: ${format(k, before[k])} → ${format(k, after[k])}`;
    });
}

const TRACKING_LABELS: Record<string, string> = { carrier: "Carrier", ref: "Tracking number", url: "Tracking link", milestone: "Stage", eta: "Estimated delivery", note: "Note" };
function trackingValue(key: string, v: unknown): string {
  if (!v) return "not set";
  if (key === "milestone") return MILESTONE_LABELS[v as keyof typeof MILESTONE_LABELS] ?? String(v);
  if (key === "eta") return day(v);
  return String(v);
}

export function describeActivity(e: AuditEntry, lookups?: ActivityLookups): ActivityText {
  const before = obj(e.oldValue);
  const after = obj(e.newValue);
  const product = (id: unknown) => lookups?.products[String(id)] ?? `Product #${String(id)}`;
  const item = (id: unknown, note = ""): ProductLine => ({ variantId: Number(id), templateId: lookups?.templates?.[String(id)], name: product(id), note });
  const person = () => (e.entityId && lookups?.people[e.entityId]) || "a team member";
  const order = (e.entityId && lookups?.orders[e.entityId]) || String(after.orderNumber ?? "");
  const theOrder = order ? `Order ${order}` : "Order";
  const tier = (r: Obj) => (Number(r.minQty ?? 1) > 1 ? ` (from ${Number(r.minQty)} units)` : "");
  const price = (v: unknown) => (v === null || v === undefined ? "no price" : money(Number(v)));
  const tax = (v: unknown) => (v === "inclusive" ? "including tax" : "excluding tax");
  const dates = (r: Obj) => [r.startsAt ? `starts ${day(r.startsAt)}` : "", r.endsAt ? `ends ${day(r.endsAt)}` : ""].filter(Boolean).join(", ");
  const priceChanges = () => {
    const old = list(e.oldValue);
    return list(e.newValue).map((r) => {
      const was = old.find((o) => o.variantId === r.variantId && Number(o.minQty ?? 1) === Number(r.minQty ?? 1));
      const when = dates(r);
      return item(r.variantId, `${price(was?.pricePaise)} → ${price(r.pricePaise)} ${tax(r.taxBasis)}${tier(r)}${when ? `, ${when}` : ""}`);
    });
  };
  const t = (title: string, ...details: (ActivityLine | false | null | undefined)[]): ActivityText => ({ title, details: details.filter((d): d is ActivityLine => !!d) });

  switch (e.event) {
    case "dealer.created":
      return t("Dealer account created", after.displayName ? `Name: ${after.displayName}` : null, after.code ? `Dealer code: ${after.code}` : null);
    case "dealer.updated":
      return t("Dealer details changed", ...changes(before, after));
    case "account.updated":
      return t("Dealer updated their account details", ...changes(before, after));
    case "branding.updated":
      return t("Portal branding changed", ...changes(before, after));
    case "dealer.activated":
      return t("Dealer signed in for the first time and became active");
    case "dealer.suspended":
      return t("Dealer suspended", after.bulk ? "Suspended together with other dealers" : null);
    case "dealer.unarchived":
      return t("Dealer unarchived");
    case "dealer.archived":
      return t("Dealer archived");
    case "dealer.reactivated":
      return t("Dealer reactivated");
    case "odoo.partner_linked":
      return t("Linked to a customer record in Odoo");

    case "invite.sent":
      return t("Invitation email sent", after.email ? `To: ${after.email}` : null);
    case "temp_login.created":
      return t("Temporary login created", after.email ? `For: ${after.email}` : null);
    case "temp_login.reissued":
      return t("New temporary password issued", `For: ${after.phone ?? person()}`);
    case "auth.reset_sent":
      return t("Password reset email sent", after.email ? `To: ${after.email}` : null);
    case "auth.sessions_revoked":
      return t("All users signed out", after.users !== undefined ? `${plural(after.users, "user")} signed out` : null);
    case "team.user_added":
      return t("User added to the team", [after.name, after.email, after.phone].filter(Boolean).join(" / "));
    case "team.user_renamed":
      return t("User's name saved", before.name ? `${before.name} → ${after.name}` : String(after.name ?? ""));
    case "team.user_updated":
      return t("User's sign-in details changed", ...changes(before, after, { email: "Email", phone: "Mobile number" }));
    case "team.user_activated":
      return t("User signed in for the first time");
    case "team.user_disabled":
      return t("User disabled", person());
    case "team.user_enabled":
      return t("User enabled", person());

    case "access.assigned": {
      const ids = Array.isArray(after.variantIds) ? after.variantIds : [];
      return t(`${plural(ids.length, "product")} added to the catalogue`, ...ids.map((id) => item(id)));
    }
    case "access.unassigned": {
      const rows = list(e.oldValue);
      return t(`${plural(rows.length, "product")} removed from the catalogue`, ...rows.map((r) => item(r.variantId)));
    }
    case "access.updated":
      return t("Product settings changed", item(e.entityId), ...changes(before, after, { visible: "Visible to dealer", orderable: "Can be ordered", min: "Minimum quantity", multiple: "Sold in multiples of" }));
    case "catalog.copied": {
      const from = e.entityId ? lookups?.dealers[e.entityId] : null;
      return t(
        `Catalogue copied from ${from ?? "another dealer"}`,
        `${plural(after.assigned, "product")} added`,
        after.withPrices ? `${plural(after.drafted, "price")} copied as drafts` : "Prices were not copied"
      );
    }

    case "price.draft_saved":
      return t("Price saved as draft (not yet visible to dealer)", item(after.variantId, [`${price(after.pricePaise)} ${tax(after.taxBasis)}${tier(after)}`, dates(after)].filter(Boolean).join(", ")));
    case "price.published":
      return t("Prices published to the dealer", ...priceChanges());
    case "price.reverted":
      return t("Previous price restored", ...priceChanges());
    case "price.draft_discarded":
      return t("Draft prices discarded", ...list(e.oldValue).map((r) => item(r.variantId, price(r.pricePaise))));
    case "price.tier_removed":
      return t("Quantity price removed", item(before.variantId, `${price(before.pricePaise)}${tier(before)}`));
    case "price.applied_to_variants":
      return t("Price applied to the product's other variants", item(after.fromVariantId, "Price copied from this one"), `${plural(after.drafted, "draft price")} created`);
    case "price.bulk_adjusted":
      return t(`Prices ${Number(after.percent) < 0 ? "reduced" : "increased"} by ${Math.abs(Number(after.percent))}% (as drafts)`, `${plural(after.drafted, "price")} changed`, Number(after.skipped) > 0 ? `${after.skipped} skipped` : null);
    case "price.imported":
      return t("Prices imported from a file", `${plural(after.drafted, "draft price")} created`, Number(after.assigned) > 0 ? `${plural(after.assigned, "product")} added to the catalogue` : null, Number(after.skipped) > 0 ? `${plural(after.skipped, "row")} skipped` : null);

    case "offer.created":
      return t("Offer added", after.title ? String(after.title) : null);
    case "offer.deleted":
      return t("Offer deleted");

    case "order.placed":
      return t(
        `${theOrder} placed`,
        after.totalPaise !== undefined ? `Total ${money(Number(after.totalPaise))}, ${plural(after.lines, "item line")}` : null,
        ...((e.entityId && lookups?.orderItems?.[e.entityId]) || []).map((i) => ({ variantId: i.variantId, templateId: i.templateId, name: i.name, note: `Quantity ${i.quantity}` }))
      );
    case "order.synced":
      return t(`${theOrder} sent to Odoo`, after.odooOrder ? `Odoo quotation ${after.odooOrder}` : null);
    case "order.sync_failed":
      return t(`${theOrder} could not be sent to Odoo`, after.error ? String(after.error) : null);
    case "order.accepted":
      return t(`${theOrder} accepted`);
    case "order.rejected":
      return t(`${theOrder} rejected`, after.reason ? `Reason: ${after.reason}` : null);
    case "order.status_changed":
      return t(`${theOrder}: status changed`, `${STATUS_WORDS[String(before.status)] ?? before.status} → ${STATUS_WORDS[String(after.status)] ?? after.status}`);
    case "order.payment_received": {
      const amount = after.amountPaise ?? after.totalPaise;
      return t(`${theOrder}: payment received`, amount ? money(Number(amount)) : null, after.method === "razorpay" ? "Paid online with Razorpay" : after.method === "manual" ? "Marked as received by Delite" : null, after.paymentId ? `Razorpay payment ID ${after.paymentId}` : null);
    }
    case "order.payment_duplicate":
      return t(`${theOrder}: extra payment received, refund needed`, after.amountPaise ? money(Number(after.amountPaise)) : null, after.paymentId ? `Razorpay payment ID ${after.paymentId}` : null, "The order was already paid. Refund this payment in Razorpay.");
    case "order.payment_failed":
      return t(`${theOrder}: online payment failed`, after.reason ? String(after.reason) : null);
    case "order.payment_amount_mismatch":
      return t(`${theOrder}: online payment not applied`, `Expected ${money(Number(after.expectedPaise))}, Razorpay received ${money(Number(after.receivedPaise))}`, after.paymentId ? `Razorpay payment ID ${after.paymentId}` : null, "The order stays locked. Check the payment in Razorpay.");
    case "order.payment_undone":
      return t(`${theOrder}: payment marked as not received`);
    case "order.tracking_updated": {
      const diff = changes(before, after, TRACKING_LABELS, trackingValue);
      return t(`${theOrder}: tracking updated`, ...(diff.length ? diff : ["Saved without any change"]));
    }

    case "product.submitted":
      return t("Product sent for approval", after.name ? String(after.name) : null);
    case "product.updated":
      return t("Product request edited", after.name ? String(after.name) : null);
    case "product.approved":
      return t("Product approved and created in Odoo", after.name ? String(after.name) : null, after.nameWas ? `The dealer called it: ${after.nameWas}` : null, after.sellingPricePaise ? `Selling price ${money(Number(after.sellingPricePaise))}${after.dealerPricePaise ? `, dealer's price ${money(Number(after.dealerPricePaise))}` : ""}` : null, after.published ? "Shown on the website" : "Hidden from the website");
    case "product.changes_requested":
      return t("Product sent back for changes", after.name ? String(after.name) : null, after.note ? String(after.note) : null);
    case "product.odoo_refused":
      return t(`Odoo refused to ${["archive", "unarchive", "show", "hide"].includes(String(after.tried)) ? after.tried : "create"} a product, so nothing changed`, after.name ? String(after.name) : null, after.error ? String(after.error) : null);
    case "product.archived":
      return t("Product archived", after.name ? String(after.name) : null, after.note ? `Reason: ${after.note}` : null, after.dealerAsked ? `The dealer asked: ${after.dealerAsked}` : null);
    case "product.unarchived":
      return t("Product unarchived", after.name ? String(after.name) : null, after.published ? "Shown on the website" : "Hidden from the website");
    case "product.shown":
      return t("Product shown on the website", after.name ? String(after.name) : null);
    case "product.hidden":
      return t("Product hidden from the website", after.name ? String(after.name) : null);
    case "product.kept":
      return t("Product kept, although the dealer asked to remove it", after.name ? String(after.name) : null, after.note ? `Reason: ${after.note}` : null);
    case "product.removal_asked":
      return t("Dealer asked to remove a product", after.name ? String(after.name) : null, after.reason ? `Reason: ${after.reason}` : null);
    case "product.removal_cancelled":
      return t("Dealer no longer wants a product removed", after.name ? String(after.name) : null);
    case "product.deleted":
      return t("Product deleted by the dealer before approval", after.name ? String(after.name) : null);
    case "product.rejected":
      return t("Product rejected", after.name ? String(after.name) : null, after.note ? `Reason: ${after.note}` : null);

    case "support.request_created":
      return t(
        "Support request raised",
        after.subject ? String(after.subject) : null,
        `${SUPPORT_CATEGORY_LABELS[after.category as keyof typeof SUPPORT_CATEGORY_LABELS] ?? after.category}, ${SUPPORT_PRIORITY[after.priority as keyof typeof SUPPORT_PRIORITY]?.label ?? after.priority} priority`
      );
    case "support.request_updated": {
      const status = (v: unknown) => SUPPORT_STATUS[v as keyof typeof SUPPORT_STATUS]?.label ?? String(v);
      return t("Support request updated", before.status !== after.status ? `Status: ${status(before.status)} → ${status(after.status)}` : null, after.replied ? "Reply sent to the dealer" : null);
    }

    case "security.denied":
      return t(
        "Sign-in or access refused",
        after.reason === "user_disabled" ? "This user is disabled" : after.reason === "wrong_portal" ? "Tried to use another dealer's portal address" : after.reason === "not_a_dealer_user" ? "The account is not a dealer user" : after.reason ? humanise(String(after.reason)) : null
      );
    case "security.cross_tenant_denied":
      return t("Blocked an attempt to open another dealer's order");

    default:
      return t(
        humanise(e.event),
        ...Object.entries(after)
          .filter(([, v]) => v === null || typeof v !== "object")
          .map(([k, v]) => `${FIELD_LABELS[k] ?? humanise(k)}: ${show(k, v)}`)
      );
  }
}
