/**
 * Browser cache for PUBLIC data only (catalogue, published CMS content). Never put anything tied to
 * a signed-in person here — it is written to localStorage.
 *
 * Younger than `freshMs`: returned as is. Younger than `maxAgeMs`: returned immediately and
 * refreshed in the background for next time. Older: fetched again. Failures are never stored.
 * See Documentations MD/loading-and-caching.md.
 */
const PREFIX = "delite:cache:v1:";
const MAX_STORED_CHARS = 300_000;

interface Entry {
  at: number;
  value: unknown;
}

const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function storedKeys(store: Storage, startsWith: string): string[] {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i);
    if (key?.startsWith(PREFIX + startsWith)) keys.push(key);
  }
  return keys;
}

function read(key: string): Entry | undefined {
  const held = memory.get(key);
  if (held) return held;
  try {
    const raw = storage()?.getItem(PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as Entry;
    memory.set(key, entry);
    return entry;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): void {
  const entry = { at: Date.now(), value };
  memory.set(key, entry);
  const store = storage();
  if (!store) return;
  const raw = JSON.stringify(entry);
  if (raw.length > MAX_STORED_CHARS) return;
  try {
    store.setItem(PREFIX + key, raw);
  } catch {
    // Storage full: drop our own entries and try once more.
    try {
      storedKeys(store, "").forEach((k) => store.removeItem(k));
      store.setItem(PREFIX + key, raw);
    } catch {
      /* memory copy still works */
    }
  }
}

export function cached<T>(key: string, load: () => Promise<T>, { freshMs, maxAgeMs }: { freshMs: number; maxAgeMs: number }): Promise<T> {
  const refresh = (): Promise<T> => {
    let pending = inflight.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = load()
        .then((value) => {
          write(key, value);
          return value;
        })
        .finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    return pending;
  };

  const entry = read(key);
  const age = entry ? Date.now() - entry.at : Infinity;
  if (!entry || age >= maxAgeMs) return refresh();
  if (age >= freshMs) refresh().catch(() => {});
  return Promise.resolve(entry.value as T);
}

export function clearCached(startsWith = ""): void {
  for (const key of [...memory.keys()]) if (key.startsWith(startsWith)) memory.delete(key);
  const store = storage();
  if (store) storedKeys(store, startsWith).forEach((k) => store.removeItem(k));
}
