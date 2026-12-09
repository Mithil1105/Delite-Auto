import { supabase } from "../../lib/supabaseClient";
import { clearPrivateReads, readPrivate, writePrivate } from "../../lib/sessionReadCache";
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

const READ_ACTION = /^me(\.|$)|^insights$|^preview\.(catalog|read)$|\.(list|get|categories|searchMaster|history|summary|pendingCount|openCount|listManagers)$/;

// The database is in Tokyo (ap-northeast-1); by default functions run near the caller (Mumbai), so every
// query crossed that distance. Actions that only use the database run next to it. Actions that also call
// Odoo keep the default region, which is much closer to Odoo. Add new Odoo-backed actions here.
const ODOO_ACTION = /^(catalog\.(list|categories|get|searchMaster|assign)|cart\.(get|setItem|acknowledge|removeInvalid)|orders\.(place|get|reorder|retrySync|accept|reject|trackingUpdate|reconcile)|prices\.(importPreview|importCommit)|preview\.(catalog|read)|audit\.list|me\.extra)$/;
const DATABASE_REGION = "ap-northeast-1";

// The admin's "Preview as dealer" shows the dealer portal's own screens. While it is open, the portal's reads are
// answered from the dealer's data by an admin-only action, and everything that would change something is refused.
let previewDealerId: string | null = null;
const PREVIEW_READS = /^(me\.(essential|extra)|catalog\.(list|categories|get)|orders\.(list|get)|support\.list|team\.list|account\.get)$/;
export function setDealerPreview(dealerId: string | null): void {
  previewDealerId = dealerId;
  readCache.clear();
}
export const isDealerPreview = (): boolean => previewDealerId !== null;

export function functionPath(fn: DealerFunction, action: string, payload: Record<string, unknown>): string {
  // `live: false` (the admin price grid, the first look at an order) is database-only.
  const usesOdoo = ODOO_ACTION.test(action) && !((action === "catalog.get" || action === "orders.get") && payload.live === false);
  return usesOdoo ? fn : `${fn}?forceFunctionRegion=${DATABASE_REGION}`;
}

// Last results of read requests, kept in memory and in sessionStorage (emptied when the tab closes, never
// in localStorage), so a refresh still opens screens at once. useApi always refetches behind what it shows.
// Any other action, or a change of signed-in user, empties it. Read by useApi in ../ui.tsx.
const storageKey = (key: string): string => {
  let h = 5381;
  for (let i = 0; i < key.length; i += 1) h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  return `dealer:${(h >>> 0).toString(36)}:${key.length}`;
};
class PersistentReadCache extends Map<string, unknown> {
  override has(key: string): boolean {
    return super.has(key) || readPrivate(storageKey(key)) !== undefined;
  }
  override get(key: string): unknown {
    if (super.has(key)) return super.get(key);
    const value = readPrivate(storageKey(key));
    if (value !== undefined) super.set(key, value);
    return value;
  }
  override set(key: string, value: unknown): this {
    super.set(key, value);
    writePrivate(storageKey(key), value);
    return this;
  }
  override clear(): void {
    super.clear();
    clearPrivateReads("dealer:");
  }
}
export const readCache = new PersistentReadCache();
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

let cacheOwner: string | null | undefined;
supabase?.auth.onAuthStateChange((_event, session) => {
  const owner = session?.user.id ?? null;
  // The first answer on a page load is the person already signed in: keep what the tab remembered for them.
  if (cacheOwner !== undefined && owner !== cacheOwner) readCache.clear();
  cacheOwner = owner;
});

/** The single door every dealer/admin-dealers request goes through (Supabase Edge Functions). */
export async function callApi<T>(fn: DealerFunction, action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new ApiError("NOT_CONFIGURED", "The portal isn't connected to its backend yet.");
  if (previewDealerId && fn === "dealer-portal") {
    if (!PREVIEW_READS.test(action)) throw new ApiError("READ_ONLY", "This is a preview. Nothing can be changed here.");
    return callApi<T>("admin-dealers", "preview.read", { dealerId: previewDealerId, readAction: action, readPayload: payload });
  }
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

