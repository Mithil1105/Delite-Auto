import { slugFromPath } from "../../../supabase/functions/_shared/dealer/portalAddress";

/**
 * Which dealer portal address are we on?
 *   www.deliteauto.com/dealer          -> the shared portal (no slug)
 *   www.deliteauto.com/dealer/<slug>   -> that one dealer's own branded portal; the same on 4nmats.com and localhost
 *   <slug>.dealers.deliteauto.com      -> the older subdomain style, not connected; <slug>.localhost still works for testing
 * The slug only selects branding and tags requests so the server can refuse another dealer's account;
 * identity and data access always come from the signed-in session, never from the host or path.
 */
const BASE = String(import.meta.env.VITE_DEALER_BASE_DOMAIN ?? "dealers.deliteauto.com").toLowerCase().replace(/^\.+/, "");
const NOT_A_DEALER = new Set(["www", "staging", "dealers", "admin", "api"]);

export function currentPortalSlug(): string | null {
  if (typeof location === "undefined") return null;
  const host = location.hostname.toLowerCase();
  for (const suffix of [`.${BASE}`, ".localhost"]) {
    if (host.endsWith(suffix)) {
      const sub = host.slice(0, -suffix.length);
      if (sub && !sub.includes(".") && !NOT_A_DEALER.has(sub)) return sub;
    }
  }
  return onDealerDomain() ? null : slugFromPath(location.pathname);
}

/** True when the app is served at the root of a dealer domain (not under /dealer on the shared dev server). */
export function onDealerDomain(): boolean {
  if (typeof location === "undefined") return false;
  const host = location.hostname.toLowerCase();
  return host === BASE || host.endsWith(`.${BASE}`) || host.startsWith("dealers.");
}

/** A product's page on the shopper website, marked as the dealer's own so the page highlights it for them. */
export function liveProductUrl(slug: string): string {
  return `${onDealerDomain() ? "https://www.deliteauto.com" : ""}/product/${slug}?yours=1`;
}
