import { Lock } from "lucide-react";
import { MILESTONE_LABELS, ORDER_MILESTONES, type OrderMilestone } from "./lib/dealerApi";

/** The order's stages. Until the payment is done, the ones after "Confirmed" are blurred behind a lock. */
export function OrderStages({ milestone, locked, color = "var(--dealer-accent)" }: { milestone: OrderMilestone; locked: boolean; color?: string }) {
  const at = ORDER_MILESTONES.indexOf(milestone);
  const open = locked ? ORDER_MILESTONES.slice(0, at + 1) : ORDER_MILESTONES;
  const waiting = locked ? ORDER_MILESTONES.slice(at + 1) : [];
  const chip = "text-[11.5px] font-medium px-2.5 py-1 rounded-full";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ol className="flex flex-wrap gap-2" aria-label="Order progress">
        {open.map((m, i) => (
          <li key={m} className={`${chip} ${i <= at ? "text-white" : "bg-steel-100 text-steel-500"}`} style={i <= at ? { background: color } : undefined}>{MILESTONE_LABELS[m]}</li>
        ))}
      </ol>
      {waiting.length > 0 && (
        <div className="relative" role="img" aria-label="Next stages are locked until payment is done">
          <div className="flex flex-wrap gap-2 blur-[3px] select-none" aria-hidden>
            {waiting.map((m) => <span key={m} className={`${chip} bg-steel-100 text-steel-500`}>{MILESTONE_LABELS[m]}</span>)}
          </div>
          <span className="absolute left-1/2 top-1/2 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-ink shadow-sm" aria-hidden><Lock className="h-4 w-4" /></span>
        </div>
      )}
    </div>
  );
}
