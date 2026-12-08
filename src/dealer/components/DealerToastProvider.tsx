import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, CircleX, PackageCheck, X } from "lucide-react";
import { announceOrder, orderSoundBlocked, unlockOrderAnnouncement, type OrderAlertKind } from "../lib/orderAnnouncement";

interface ToastEntry {
  id: number;
  kind: OrderAlertKind;
  title: string;
  message: string;
}

interface DealerToastContextValue {
  showToast: (message: string, kind?: OrderAlertKind, spokenMessage?: string) => void;
}

const DealerToastContext = createContext<DealerToastContextValue | null>(null);

/** Toast for order updates while the dealer is active (spec: durable bell/inbox + a toast for new
 * updates) — same single-slot queue+auto-dismiss pattern as admin/components/AdminToastProvider.tsx. */
export function DealerToastProvider({ children, soundEnabled = true }: { children: ReactNode; soundEnabled?: boolean }) {
  const [toast, setToast] = useState<ToastEntry | null>(null);
  const idRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);

  // Browsers require a user gesture before Web Audio can play. Unlock on the first interaction
  // anywhere in the portal, so realtime alerts work even if the dealer never opens Account.
  useEffect(() => {
    if (!soundEnabled) return;
    const unlock = () => unlockOrderAnnouncement();
    window.addEventListener("pointerdown", unlock, { once: true, capture: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock);
    };
  }, [soundEnabled]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (!toast) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setToast(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [toast]);

  const showToast = useCallback((message: string, kind: OrderAlertKind = "progress", spokenMessage = message) => {
    idRef.current += 1;
    const title = kind === "accepted" ? "Order confirmed" : kind === "rejected" ? "Order rejected" : "Order progress updated";
    setToast({ id: idRef.current, kind, title, message });
    if (soundEnabled) announceOrder(kind, spokenMessage);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setToast(null), 12000);
  }, [soundEnabled]);

  return (
    <DealerToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/35 p-4 print:hidden" onClick={() => setToast(null)}>
          <section role="status" aria-live="assertive" aria-atomic="true" onClick={(event) => event.stopPropagation()} className="relative w-full max-w-md rounded-xl border border-line bg-white p-6 text-center shadow-2xl">
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss order update" className="absolute right-5 top-5 grid h-9 w-9 place-items-center rounded-md text-steel-500 hover:bg-steel-50"><X className="h-5 w-5" /></button>
            <div className={`mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full ${toast.kind === "accepted" ? "bg-emerald-100 text-emerald-700" : toast.kind === "rejected" ? "bg-rose-100 text-rose-700" : "bg-sky-100 text-sky-700"}`}>
              {toast.kind === "accepted" ? <CheckCircle2 className="h-7 w-7" /> : toast.kind === "rejected" ? <CircleX className="h-7 w-7" /> : <PackageCheck className="h-7 w-7" />}
            </div>
            <h2 className="text-xl font-semibold text-ink">{toast.title}</h2>
            <p className="mt-2 whitespace-pre-line text-[14px] leading-6 text-steel-700">{toast.message}</p>
            {soundEnabled && <p className="mt-4 text-[11.5px] text-steel-500">{orderSoundBlocked() ? "Click anywhere to hear this alert." : "Sound enabled · You can mute alerts in Account settings"}</p>}
          </section>
        </div>
      )}
    </DealerToastContext.Provider>
  );
}

export function useDealerToast(): DealerToastContextValue {
  const ctx = useContext(DealerToastContext);
  if (!ctx) throw new Error("useDealerToast must be used within DealerToastProvider");
  return ctx;
}
