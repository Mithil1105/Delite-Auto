import { useState } from "react";
import { Check, Search } from "lucide-react";
import { brandingImageUrl } from "../../../dealer/lib/media";
import { matchesSearch } from "../../../../supabase/functions/_shared/search";
import type { DealerListRow } from "./adminDealerApi";

export const productCount = (n: number) => `${n} product${n === 1 ? "" : "s"}`;

/** Pick one dealer from a searchable list of cards. Native radios, so arrow keys work. */
export function DealerChoiceList({ dealers, value, onChange }: { dealers: DealerListRow[]; value: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState("");
  const shown = dealers.filter((d) => matchesSearch([d.displayName, d.dealerCode, d.legalName], q));
  return (
    <div className="border border-line rounded-xl overflow-hidden">
      <label className="flex items-center gap-2 px-3 border-b border-line bg-steel-50 focus-within:bg-white">
        <Search className="w-4 h-4 shrink-0 text-steel-500" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dealers" aria-label="Search dealers" className="w-full h-10 bg-transparent text-[13.5px] focus:outline-none" />
      </label>
      <div role="radiogroup" aria-label="Copy from" className="max-h-64 overflow-y-auto p-1.5 space-y-1">
        {shown.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-steel-500">No dealer matches “{q}”.</p>}
        {shown.map((d) => {
          const chosen = d.id === value;
          const logo = brandingImageUrl(d.logoPath);
          return (
            <label key={d.id} className={`flex items-center gap-3 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-ink/30 ${chosen ? "border-[var(--dealer-accent)] bg-steel-50" : "border-transparent hover:bg-steel-50"}`}>
              <input type="radio" name="copy-from" className="sr-only" checked={chosen} onChange={() => onChange(d.id)} />
              {logo
                ? <img src={logo} alt="" className="w-9 h-9 shrink-0 rounded-lg object-contain border border-line bg-white" />
                : <span aria-hidden className="w-9 h-9 shrink-0 grid place-items-center rounded-lg text-white font-semibold uppercase" style={{ background: d.accentColor ?? "#10148F" }}>{d.displayName.charAt(0)}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium">{d.displayName}</span>
                <span className="block truncate text-[11.5px] text-steel-500">{d.dealerCode}</span>
              </span>
              <span className="shrink-0 rounded-full bg-steel-100 px-2 py-0.5 text-[11px] font-semibold text-steel-700">{productCount(d.assignedCount)}</span>
              <span aria-hidden className={`w-5 h-5 shrink-0 grid place-items-center rounded-full border ${chosen ? "border-transparent bg-[var(--dealer-accent)] text-white" : "border-line text-transparent"}`}><Check className="w-3 h-3" /></span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
