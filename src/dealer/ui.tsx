import { fastPhoto } from "../lib/photo";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PageLoader } from "../components/ui/Loader";
import { AlertTriangle, Inbox } from "lucide-react";
import { formatPaise } from "../../supabase/functions/_shared/dealer/pricing";
import { ApiError, captureReads, onDataChanged, readCache } from "./lib/transport";

export const money = formatPaise;

export const inputClass = "w-full h-10 px-3 border border-line bg-white text-[14px] rounded-md focus:outline-none focus:border-ink focus-visible:ring-2 focus-visible:ring-[var(--dealer-accent)]/30 transition-colors";
export const labelClass = "block text-[12px] font-medium uppercase tracking-wide mb-1.5 text-steel-500";
const btnBase = "inline-flex items-center justify-center gap-2 h-10 px-5 rounded-md text-[13.5px] font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dealer-accent)]/40";
/** Grey while it can't be pressed (nothing to save yet), the accent colour once it can. */
export const btnPrimary = `${btnBase} text-white bg-[var(--dealer-accent)] hover:brightness-95 active:brightness-90 disabled:!bg-steel-100 disabled:text-steel-500 disabled:opacity-100 disabled:hover:brightness-100`;
export const btnOutline = `${btnBase} border border-line bg-white text-ink hover:bg-steel-50`;
export const btnDanger = `${btnBase} border border-sale/40 text-sale bg-white hover:bg-sale/5`;

/** Loads data with explicit loading/error states and a reload handle. A request already answered in
 * this visit is shown at once and refreshed behind it (the top bar shows the refresh); anything new
 * flips `loading` true. After `dataChanged()` it refetches without any loader, keeping the screen. */
export function useApi<T>(loader: () => Promise<T>, deps: unknown[]): { data: T | null; error: ApiError | null; loading: boolean; reload: () => void; refresh: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const quiet = useRef(false);
  const shown = useRef(false);
  shown.current = data !== null;
  const awaited = useRef(false); // the screen shows a loader or faded rows for an answer that has not come

  useEffect(
    () =>
      onDataChanged(() => {
        quiet.current = true;
        setTick((t) => t + 1);
      }),
    []
  );

  useLayoutEffect(() => {
    let cancelled = false;
    const silent = quiet.current;
    quiet.current = false;
    if (!silent) setError(null);
    const { promise, key: cacheKey } = captureReads(loaderRef.current, tick > 0 ? "fresh" : undefined);
    if (cacheKey !== null && readCache.has(cacheKey)) {
      setData(readCache.get(cacheKey) as T);
      setLoading(false);
      awaited.current = false;
    } else if (!silent) {
      setLoading(true);
      awaited.current = true;
    }
    promise.then(
      (res) => {
        if (cacheKey !== null) readCache.set(cacheKey, res);
        if (cancelled) return;
        setError(null);
        setData(res);
        setLoading(false);
        awaited.current = false;
      },
      (err) => {
        if (cancelled) return;
        const failure = err instanceof ApiError ? err : new ApiError("NETWORK", "Something went wrong — please try again.");
        // A background refresh that couldn't reach the server leaves the screen as it was. Any other
        // answer (the product was removed, say) replaces it.
        if (silent && shown.current && !awaited.current) {
          if (failure.code === "NETWORK") return;
          setData(null);
        }
        setError(failure);
        setLoading(false);
        awaited.current = false;
      }
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  /** The same, but the rows on screen stay as they are until the answer comes: no loader and no fading. */
  const refresh = useCallback(() => {
    quiet.current = true;
    setTick((t) => t + 1);
  }, []);
  return { data, error, loading, reload, refresh };
}

/** Asks ahead of time and remembers the answer, so the screen that needs it opens with it. */
export async function readAhead(load: () => Promise<unknown>): Promise<void> {
  const { promise, key } = captureReads(load, "ahead");
  const answer = await promise;
  if (key !== null) readCache.set(key, answer);
}

/**
 * Gets the answers for the other choices of a filter ready, one at a time, once the page itself is showing. Build the
 * loaders with the same function as the page's own useApi loader, so both use the same remembered answer.
 * Only for actions that change nothing: order lists also re-send waiting orders to Odoo, so never load those ahead.
 */
export function useWarm(ready: boolean, loaders: (() => Promise<unknown>)[]): void {
  const waiting = useRef(loaders);
  waiting.current = loaders;
  useEffect(() => {
    if (!ready) return;
    let stopped = false;
    const run = async () => {
      for (const load of waiting.current) {
        if (stopped) return;
        try {
          await readAhead(load);
        } catch {
          return; // the click itself will ask again and show the problem
        }
      }
    };
    const t = setTimeout(run, 300);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [ready]);
}

/** A list whose filter just changed: still readable, but nothing in it can be pressed by mistake. */
export const staleList = (loading: boolean) => `transition-opacity duration-150 ${loading ? "pointer-events-none opacity-50" : ""}`;

/** First load of a page or tab: the brand animation, with no placeholder boxes. */
export function PageLoading() {
  return <PageLoader />;
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  return (
    <div role="alert" className="border border-sale/30 bg-sale/5 rounded-lg p-6 text-center">
      <AlertTriangle className="w-6 h-6 mx-auto mb-2 text-sale" aria-hidden />
      <p className="text-[14px] font-medium mb-1">{error.message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-3 max-sm:mt-1 max-sm:p-2.5 text-[13px] font-semibold underline">
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-line rounded-lg p-6 sm:p-10 text-center bg-white">
      <Inbox className="w-7 h-7 mx-auto mb-3 text-steel-300" aria-hidden />
      <h2 className="text-[15px] font-semibold mb-1">{title}</h2>
      {children && <p className="text-[13.5px] text-steel-500 max-w-[48ch] mx-auto">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** In-button spinner. For a page or section use `PageLoading`. */
export function Spinner() {
  return <span className="loader-ring" aria-hidden />;
}

export const ORDER_STATUS: Record<string, { label: string; cls: string }> = {
  pending_sync: { label: "Received", cls: "bg-amber-100 text-amber-800" },
  quotation: { label: "Awaiting confirmation", cls: "bg-sky-100 text-sky-800" },
  confirmed: { label: "Confirmed", cls: "bg-emerald-100 text-emerald-800" },
  completed: { label: "Completed", cls: "bg-steel-100 text-steel-700" },
  cancelled: { label: "Cancelled", cls: "bg-sale/10 text-sale" },
};

/** `rejected` = true when the order has a rejection reason — a cancelled order an admin actively
 * turned down reads as "Rejected" to the dealer, never the generic "Cancelled" (spec: distinguish
 * an admin rejection from any other cancellation). */
export function OrderStatusBadge({ status, rejected }: { status: string; rejected?: boolean }) {
  if (status === "cancelled" && rejected) return <span className="inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-sale/10 text-sale">Rejected</span>;
  const s = ORDER_STATUS[status] ?? { label: status, cls: "bg-steel-100 text-steel-700" };
  return <span className={`inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full ${s.cls}`}>{s.label}</span>;
}

/** Next to the status of a confirmed order: paid (with the amount when asked for) or waiting for its payment. Nothing otherwise. */
export function PaymentPill({ order, showAmount }: { order: { totalPaise: number; payment?: { amountPaise: number } | null; paymentReceivedAt?: string | null; paymentLocked?: boolean }; showAmount?: boolean }) {
  const paid = order.payment ?? (order.paymentReceivedAt ? { amountPaise: order.totalPaise } : null);
  if (paid) return <span className="inline-block whitespace-nowrap text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Paid{showAmount ? ` · ${money(paid.amountPaise)}` : ""}</span>;
  if (order.paymentLocked) return <span className="inline-block whitespace-nowrap text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Payment due</span>;
  return null;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ProductThumb({ url, name, className = "w-16 h-16" }: { url: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (url && !failed) {
    return <img src={fastPhoto(url)} alt={name} loading="lazy" onError={() => setFailed(true)} className={`${className} object-contain bg-white rounded-md border border-line`} />;
  }
  return (
    <div className={`${className} grid place-items-center rounded-md border border-line bg-gradient-to-br from-steel-50 to-steel-100 text-steel-500 font-display text-lg`} aria-hidden>
      {name.trim().charAt(0).toUpperCase()}
    </div>
  );
}
