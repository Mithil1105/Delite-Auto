/** Public URL of a branding image in the existing `marketing-media` bucket (public by design — logos
 * and banners are not confidential). Paths are validated server-side before they are ever stored. */
export function brandingImageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const base = (import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (!base) return null;
  return `${base}/storage/v1/object/public/marketing-media/${path}`;
}

/** The dealer SPA is served at the root of dealers.deliteauto.com, but under /dealer when it shares
 * the storefront's dev server. */
import { slugFromPath } from "../../../supabase/functions/_shared/dealer/portalAddress";
import { onDealerDomain } from "./portalHost";

export function dealerBasename(): string {
  const override = import.meta.env.VITE_DEALER_BASENAME;
  if (typeof override === "string") return override === "/" ? "" : override;
  if (onDealerDomain()) return "";
  // On a dealer's own address every page stays under it: /dealer/<slug>/orders.
  const slug = slugFromPath(location.pathname);
  return slug ? `/dealer/${slug}` : "/dealer";
}
