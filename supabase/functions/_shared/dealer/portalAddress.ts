// Where a dealer's own page lives: `<site>/<dealer name>`, e.g. https://www.deliteauto.com/dealer/gautam-bhai.
// Pure, so the server, the admin form and the portal itself share one set of rules.

export const PORTAL_SITES = {
  delite: { label: "Delite", base: "https://www.deliteauto.com/dealer" },
  "4nmats": { label: "4N Mats", base: "https://4nmats.com/dealer" },
} as const;
export type PortalSite = keyof typeof PORTAL_SITES;
export const PORTAL_SITE_IDS = Object.keys(PORTAL_SITES) as PortalSite[];
export const isPortalSite = (v: unknown): v is PortalSite => typeof v === "string" && Object.hasOwn(PORTAL_SITES, v);

/** The portal's own pages. A dealer with one of these names would hide that page (keep in step with DealerApp.tsx). */
export const PORTAL_PAGES = ["login", "forgot-password", "invite", "reset-password", "change-password", "support-public", "dashboard", "catalog", "cart", "checkout", "orders", "my-products", "account", "support"];
/** Names no dealer can take: the pages above, and anything that looks like Delite infrastructure. */
const RESERVED = new Set([...PORTAL_PAGES, "www", "admin", "api", "app", "dealers", "dealer", "staging", "mail", "static", "assets", "cdn", "auth", "portal", "delite", "deliteauto", "odoo", "test"]);

export const PORTAL_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
export const isReservedSlug = (slug: string): boolean => RESERVED.has(slug);

/** The dealer name in a portal path: `/dealer/gautam-bhai/orders` -> `gautam-bhai`; `/dealer/orders` -> null. */
export function slugFromPath(pathname: string): string | null {
  const slug = /^\/dealer\/([^/]+)/i.exec(pathname)?.[1].toLowerCase();
  return slug && PORTAL_SLUG_RE.test(slug) && !RESERVED.has(slug) ? slug : null;
}

export const portalAddress = (site: PortalSite, slug: string): string => `${PORTAL_SITES[site].base}/${slug}`;

/** `DEALER_NAMED_SITES`, e.g. "delite,4nmats": the sites where dealer-name addresses really open. */
export const parseConnectedSites = (raw: string | null | undefined): PortalSite[] => (raw ?? "").split(",").map((s) => s.trim()).filter(isPortalSite);

/** The address used in invite and password links. Falls back to the shared portal, so a link never leads to a page that isn't there yet. */
export function portalLinkBase(dealer: { slug?: string | null; site?: PortalSite | null }, connected: PortalSite[], shared: string): string {
  if (!dealer.slug) return shared;
  const site = dealer.site ?? "delite";
  if (connected.includes(site)) return portalAddress(site, dealer.slug);
  return connected.includes("delite") ? portalAddress("delite", dealer.slug) : shared;
}
