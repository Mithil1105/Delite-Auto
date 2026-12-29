import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import clsx from "clsx";

const SHOWN_FOR_MS = 7000;

/**
 * The message after an action. It floats over the page, so nothing on the page moves when it comes or goes. It closes
 * by itself, but not while the mouse or the keyboard is on it, and an error stays until it is closed.
 */
export function FloatingNotice({ tone, error, onClose, children, action }: { tone: "good" | "bad"; error?: boolean; onClose: () => void; children: ReactNode; action?: ReactNode }) {
  const close = useRef(onClose);
  close.current = onClose;
  const timer = useRef<number | undefined>(undefined);
  const hold = () => window.clearTimeout(timer.current);
  const start = () => {
    hold();
    if (!error) timer.current = window.setTimeout(() => close.current(), SHOWN_FOR_MS);
  };
  useEffect(() => {
    start();
    return hold;
    // Another message starts its time again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, error]);
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[80] flex justify-center sm:bottom-6">
      <div
        role={error ? "alert" : "status"}
        onMouseEnter={hold}
        onMouseLeave={start}
        onFocus={hold}
        onBlur={start}
        className={clsx("pointer-events-auto flex w-full max-w-xl flex-wrap items-center gap-3 rounded-lg border bg-white py-3 pl-4 pr-2 text-[13px] font-semibold shadow-lift", tone === "bad" ? "border-sale/40 text-sale" : "border-emerald-300 text-emerald-800")}
      >
        <span className="min-w-0 flex-1 basis-[180px] break-words">{children}</span>
        {action}
        <button type="button" aria-label="Close message" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg hover:bg-steel-100"><X className="h-4 w-4" aria-hidden /></button>
      </div>
    </div>
  );
}
