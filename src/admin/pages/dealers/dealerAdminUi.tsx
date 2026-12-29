import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import type { DealerStatus } from "./adminDealerApi";

/** Base path of the Dealers section inside the real admin shell. */
export const useAdminBase = (): string => "/admin";

/** The shared dealer UI (buttons etc.) reads its accent from a CSS variable; admin uses Delite navy. */
export const ADMIN_ACCENT_STYLE = { "--dealer-accent": "#10148F" } as CSSProperties;

const STATUS: Record<DealerStatus, string> = {
  draft: "bg-steel-100 text-steel-700",
  invited: "bg-sky-100 text-sky-800",
  active: "bg-emerald-100 text-emerald-800",
  suspended: "bg-amber-100 text-amber-800",
  archived: "bg-steel-300/40 text-steel-700",
};

export function DealerStatusBadge({ status }: { status: DealerStatus }) {
  return <span className={`inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full capitalize ${STATUS[status]}`}>{status}</span>;
}

/**
 * Every button that opens or prepares a WhatsApp message is this green, so an admin can tell at a glance which
 * buttons do that (and that they work). Same size as the other dealer buttons; fades when switched off.
 */
export const btnWhatsApp = "inline-flex items-center justify-center gap-2 h-10 px-5 rounded-md text-[13.5px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 transition disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50";
/** The compact version, on a user's card. */
export const btnWhatsAppSmall = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[12px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 transition disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50";

/** Open windows, oldest first: Esc closes only the newest, so a window opened from another leaves it open. */
const openModals: object[] = [];

export function Modal({ title, onClose, children, wide = false, size }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; size?: "full" | "xl" }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = {};
    openModals.push(me);
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openModals[openModals.length - 1] === me) close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openModals.splice(openModals.indexOf(me), 1);
      previous?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-[70] grid grid-cols-1 place-items-center p-4 max-sm:p-2" style={ADMIN_ACCENT_STYLE}>
      <div className="absolute inset-0 bg-black/45" onClick={onClose} aria-hidden />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`relative bg-white rounded-lg shadow-lift w-full ${size === "full" ? "max-w-[1400px] max-h-[94vh] supports-[height:1dvh]:max-h-[94dvh]" : size === "xl" ? "max-w-[1240px] max-h-[92vh] supports-[height:1dvh]:max-h-[92dvh]" : `${wide ? "max-w-5xl" : "max-w-lg"} max-h-[90vh] supports-[height:1dvh]:max-h-[90dvh]`} flex flex-col focus:outline-none`}>
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 max-sm:px-4 py-4 max-lg:py-2.5 border-b border-line">
          <h2 className="font-semibold text-[15px]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 -mr-1 max-lg:grid max-lg:h-10 max-lg:w-10 max-lg:shrink-0 max-lg:place-items-center max-lg:-mr-2 text-steel-500 hover:text-ink"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 max-sm:p-4 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  );
}

/** A stored date as the template shows it, dd-mm-yyyy ("" when there is none). */
export function toSheetDate(iso: string | null | undefined): string {
  const day = toDateInput(iso ?? null);
  return day ? day.split("-").reverse().join("-") : "";
}

export function toDateInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromDateInput(value: string): string | null {
  return value ? new Date(`${value}T00:00:00`).toISOString() : null;
}

export const adminInput = "h-9 px-2.5 border border-line rounded-md bg-white text-[13px] focus:outline-none focus:border-ink";
