/**
 * Remembers the last answer of a PRIVATE read (admin lists, dealer screens) so reopening a screen, or
 * refreshing the page, shows data at once while the real request runs behind it.
 *
 * Private data is never put in localStorage: it lives in memory and in sessionStorage, which the browser
 * empties when the tab closes. Everything is tied to the signed-in person and is wiped on sign-out or when
 * someone else signs in. Callers must still fetch fresh data after showing a remembered answer.
 * See Documentations MD/site-wide-caching.md.
 */
import { supabase } from "./supabaseClient";

const PREFIX = "delite:private:v1:";
const MAX_AGE_MS = 15 * 60 * 1000;
const MAX_CHARS = 1_500_000;

interface Entry {
  at: number;
  value: unknown;
}

const memory = new Map<string, Entry>();
let owner: string | null | undefined;

const store = (): Storage | null => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
};

function wipeStored(): void {
  const s = store();
  if (!s) return;
  try {
    for (const k of Object.keys(s)) if (k.startsWith(PREFIX)) s.removeItem(k);
  } catch {
    /* storage unavailable: memory only */
  }
}

/** Forget everything remembered (after a write, or when the signed-in person changes). */
export function clearPrivateReads(prefix = ""): void {
  for (const k of [...memory.keys()]) if (k.startsWith(prefix)) memory.delete(k);
  const s = store();
  if (!s) return;
  try {
    for (const k of Object.keys(s)) if (k.startsWith(PREFIX + prefix)) s.removeItem(k);
  } catch {
    /* ignore */
  }
}

supabase?.auth.onAuthStateChange((_event, session) => {
  const next = session?.user.id ?? null;
  if (owner !== undefined && next !== owner) {
    memory.clear();
    wipeStored();
  }
  owner = next;
});

export function readPrivate<T>(key: string): T | undefined {
  let entry = memory.get(key);
  if (!entry) {
    try {
      const raw = store()?.getItem(PREFIX + key);
      if (raw) {
        entry = JSON.parse(raw) as Entry;
        memory.set(key, entry);
      }
    } catch {
      entry = undefined;
    }
  }
  if (!entry) return undefined;
  if (Date.now() - entry.at > MAX_AGE_MS) {
    memory.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function writePrivate(key: string, value: unknown): void {
  const entry: Entry = { at: Date.now(), value };
  memory.set(key, entry);
  const s = store();
  if (!s) return;
  try {
    const raw = JSON.stringify(entry);
    if (raw.length > MAX_CHARS) return;
    s.setItem(PREFIX + key, raw);
  } catch {
    /* storage full: memory only */
  }
}
