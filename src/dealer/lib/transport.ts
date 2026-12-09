import { supabase } from "../../lib/supabaseClient";
import { currentPortalSlug } from "./portalHost";

/** Structured error from the dealer/admin-dealers Edge Functions (or the demo backend). */
export class ApiError extends Error {
  code: string;
  details?: unknown;
  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export type DealerFunction = "admin-dealers" | "dealer-portal";

const READ_ACTION = /^me(\.|$)|^insights$|\.(list|get|categories|searchMaster|history|summary|pendingCount|openCount|listManagers)$/;

// The database is in Tokyo (ap-northeast-1); by default functions run near the caller (Mumbai), so every
// query crossed that distance. Actions that only use the database run next to it. Actions that also call
// Odoo keep the default region, which is much closer to Odoo. Add new Odoo-backed actions here.
const ODOO_ACTION = /^(catalog\.(list|categories|get|searchMaster|assign)|cart\.(get|setItem|acknowledge|removeInvalid)|orders\.(place|get|reorder|retrySync|accept|reject|trackingUpdate|reconcile)|prices\.(importPreview|importCommit)|preview\.catalog|audit\.list|me\.extra)$/;
const DATABASE_REGION = "ap-northeast-1";

export function functionPath(fn: DealerFunction, action: string, payload: Record<string, unknown>): string {
  // `live: false` (the admin price grid, the first look at an order) is database-only.
  const usesOdoo = ODOO_ACTION.test(action) && !((action === "catalog.get" || action === "orders.get") && payload.live === false);
  return usesOdoo ? fn : `${fn}?forceFunctionRegion=${DATABASE_REGION}`;
}

// Last results of read requests, in memory only (private data is never written to the device).
// Any other action, or a change of signed-in user, empties it. Read by useApi in ../ui.tsx.
export const readCache = new Map<string, unknown>();
let captured: string[] | null = null;

const changeListeners = new Set<() => void>();
export function onDataChanged(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}
/** Someone else changed what this visit has read: forget it and let open screens refetch. */
export function dataChanged(): void {
  readCache.clear();
  changeListeners.forEach((listener) => listener());
}

/** Runs `load` and reports which read requests it started, or null if it also wrote something. */
export function captureReads<T>(load: () => Promise<T>): { promise: Promise<T>; key: string | null } {
  captured = [];
  try {
    const promise = load();
    const keys = captured;
    return { promise, key: keys.length > 0 && !keys.includes("") ? `${keys.join("|")}|${load.toString()}` : null };
  } finally {
    captured = null;
  }
}

let cacheOwner: string | null = null;
supabase?.auth.onAuthStateChange((_event, session) => {
  const owner = session?.user.id ?? null;
  if (owner !== cacheOwner) readCache.clear();
  cacheOwner = owner;
});

/** The single door every dealer/admin-dealers request goes through (Supabase Edge Functions). */
export async function callApi<T>(fn: DealerFunction, action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new ApiError("NOT_CONFIGURED", "The portal isn't connected to its backend yet.");
  // On a dealer's own address every dealer-portal call says which portal it came from, so the server can
  // refuse a sign-in that belongs to a different dealer. (Identity still comes only from the session.)
  const slug = fn === "dealer-portal" ? currentPortalSlug() : null;
  const body = slug ? { action, payload: { ...payload, portalSlug: slug } } : { action, payload };
  const isRead = READ_ACTION.test(action);
  captured?.push(isRead ? `${fn}:${JSON.stringify(body)}` : "");
  if (!isRead) readCache.clear();
  const { data, error } = await supabase.functions.invoke(functionPath(fn, action, payload), { body });
  if (error) {
    let parsed: { error?: { code?: string; message?: string; details?: unknown } } | null = null;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") parsed = await ctx.json().catch(() => null);
    // A 401 means the server answered but refused the sign-in (expired, or ended from elsewhere). If
    // Auth agrees the session is gone, drop the dead local copy so the app shows its sign-in page.
    if (ctx?.status === 401) {
      const { error: sessionError } = await supabase.auth.getUser();
      const status = (sessionError as { status?: number } | null)?.status;
      if (sessionError && status !== undefined && status >= 400 && status < 500) await supabase.auth.signOut({ scope: "local" });
      throw new ApiError("UNAUTHENTICATED", parsed?.error?.message ?? "Your sign-in has expired — please sign in again.");
    }
    // A server that answered with an error but no readable reply (a gateway timeout, a stopped worker) is
    // not a connection problem. After a write, say so: the change may or may not have gone through.
    const serverStopped = ctx?.status !== undefined && ctx.status >= 500;
    const fallback = serverStopped
      ? isRead
        ? "The server took too long to answer. Please try again."
        : "The server took too long to answer. Refresh to see whether your change was saved, then try again."
      : "Couldn't reach the server — check your connection and try again.";
    throw new ApiError(parsed?.error?.code ?? "NETWORK", parsed?.error?.message ?? fallback, parsed?.error?.details);
  }
  // Clear again after a write: a read that was in flight during it may have stored old data.
  if (!isRead) readCache.clear();
  return data as T;
}

