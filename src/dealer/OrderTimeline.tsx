import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { OrderTimelineEvent } from "./lib/dealerApi";

/** How many of the latest updates show before "View more". */
export const TIMELINE_PREVIEW = 4;

/** Order timeline used by both portals: oldest to newest, with the earlier updates tucked away. */
export function OrderTimeline({ items, dotClass, children }: { items: OrderTimelineEvent[]; dotClass: string; children: (item: OrderTimelineEvent) => ReactNode }) {
  const [open, setOpen] = useState(false);
  // Hiding a single row would save nothing, since the button takes a row itself.
  const hidden = items.length > TIMELINE_PREVIEW + 1 ? items.length - TIMELINE_PREVIEW : 0;
  const shown = open || !hidden ? items : items.slice(hidden);
  return (
    <>
      <ol className="space-y-2 border-l border-line pl-4">
        {shown.map((t, i) => (
          <li key={items.length - shown.length + i} className="relative">
            <span className={`absolute -left-[21px] top-1 w-2 h-2 rounded-full ${dotClass}`} aria-hidden />
            {children(t)}
          </li>
        ))}
      </ol>
      {hidden > 0 && (
        <button type="button" className="mt-3 max-sm:mt-1 max-sm:min-h-10 inline-flex items-center gap-1 font-semibold text-steel-700 hover:text-ink underline-offset-2 hover:underline" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? <>View less <ChevronUp className="w-4 h-4" aria-hidden /></> : <>View more ({hidden} earlier) <ChevronDown className="w-4 h-4" aria-hidden /></>}
        </button>
      )}
    </>
  );
}
