import { useEffect, useState } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { PORTAL_SITE_IDS, PORTAL_SITES, portalAddress, type PortalSite } from "../../../../supabase/functions/_shared/dealer/portalAddress";
import { inputClass, labelClass } from "../../../dealer/ui";
import { adminDealers } from "./adminDealerApi";
import { phoneButton } from "../../components/phone";

const NOT_OPEN: Record<PortalSite, string> = {
  delite: "Opens after the next website update",
  "4nmats": "Opens once 4nmats.com is connected",
};
const plain = (url: string) => url.replace(/^https:\/\/(www\.)?/, "");

/** The dealer's name in the address, and which website it is on. */
export function PortalAddressFields({ slug, site, suggestion, onSlug, onSite, shown }: {
  slug: string;
  site: PortalSite;
  suggestion: string;
  onSlug: (slug: string) => void;
  onSite: (site: PortalSite) => void;
  shown: (id: string) => string | undefined;
}) {
  // null until the server says so; a wrong "not open" would only be confusing.
  const [connected, setConnected] = useState<PortalSite[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    adminDealers.portalSites().then((r) => !cancelled && setConnected(r.connected), () => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const problem = shown("df-slug");
  return (
    <fieldset className="border border-line rounded-lg p-4 space-y-4">
      <legend className="px-2 text-[12px] font-medium uppercase tracking-wide text-steel-500">Dealer portal address</legend>
      <div>
        <label className={labelClass} htmlFor="df-slug">Dealer name in the address (optional)</label>
        <input id="df-slug" {...(problem ? { "aria-invalid": true, "aria-describedby": "df-slug-error" } : {})} className={`${inputClass} max-w-sm lowercase ${problem ? "!border-sale ring-2 ring-sale/30 !bg-sale/5" : ""}`} maxLength={30} value={slug} placeholder={`e.g. ${suggestion || "apex-motors"}`} onChange={(e) => onSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} />
        {problem && <p id="df-slug-error" role="alert" className="mt-1 text-[12.5px] font-medium text-sale">{problem}</p>}
        {!slug && <p className="mt-1.5 text-[12px] text-steel-500">Leave empty to use the shared portal, {plain(PORTAL_SITES.delite.base)}. {suggestion && <button type="button" className={`underline ${phoneButton}`} onClick={() => onSlug(suggestion)}>Use “{suggestion}”</button>}</p>}
      </div>
      <div role="radiogroup" aria-label="Website for this address" className="grid gap-3 sm:grid-cols-2">
        {PORTAL_SITE_IDS.map((id) => {
          const on = id === site;
          const Icon = on ? CheckCircle2 : Circle;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} onClick={() => onSite(id)} className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${on ? "border-[var(--dealer-accent)] bg-white ring-1 ring-[var(--dealer-accent)]" : "border-line bg-white hover:border-steel-500"}`}>
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${on ? "text-[var(--dealer-accent)]" : "text-steel-500"}`} aria-hidden />
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold">{PORTAL_SITES[id].label}</span>
                <span className="block break-words text-[13px] text-steel-700">{plain(portalAddress(id, slug || "dealer-name"))}</span>
                {connected && <span className={`mt-1 block text-[12px] font-medium ${connected.includes(id) ? "text-emerald-700" : "text-amber-700"}`}>{connected.includes(id) ? "Ready to use" : NOT_OPEN[id]}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {connected && slug && !connected.includes(site) && <p className="text-[12px] text-steel-500">You can save this now. Until it opens, invite and password links use {plain(connected.includes("delite") ? portalAddress("delite", slug) : PORTAL_SITES.delite.base)}</p>}
    </fieldset>
  );
}
