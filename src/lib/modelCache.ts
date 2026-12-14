/**
 * Keeps the 3D model files (~30 MB each) on the visitor's device, so only the first visit downloads them.
 *
 * The browser's own cache is not enough: Supabase Storage serves the files "no-cache", and large entries are the
 * first to be thrown out. Here each file is put into Cache Storage and read from there on every later load, with
 * no request at all; a few seconds later a small HEAD request asks whether the file has been replaced, and if so
 * the new one is fetched quietly for the next visit. Everything that can go wrong with the storage (blocked,
 * full, not available on plain http) ends in an ordinary download, never in an error.
 *
 * See Documentations MD/landing-3d-model-cache.md.
 */

const STORE = "delite-3d-models-v1";
/** localStorage: lets a page know before its first paint that the model is here (no loading screen needed). */
const FLAG = "delite:3d-model-saved:";
const RETRY_AFTER_MS = 1000;
const CHECK_AFTER_MS = 8000;

export interface ModelFileOptions {
  /** Called only while the file is really being downloaded, with 0..1. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  /** Expected size, for the progress bar when the server does not say. */
  bytes?: number;
  /** Skip the copy on the device (it turned out to be unusable). */
  fresh?: boolean;
}

export interface ModelFile {
  buffer: ArrayBuffer;
  fromDevice: boolean;
}

const nameOf = (url: string) => url.split("?")[0].split("/").pop() || url;

export function isModelSaved(name: string): boolean {
  try {
    return window.localStorage.getItem(FLAG + name) === "1";
  } catch {
    return false;
  }
}

function setSaved(name: string, saved: boolean): void {
  try {
    if (saved) window.localStorage.setItem(FLAG + name, "1");
    else window.localStorage.removeItem(FLAG + name);
  } catch {
    /* storage blocked: the loading screen simply shows */
  }
}

/** A complete .glb starts with "glTF" and states its own length. */
export function isWholeGlb(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 20) return false;
  const view = new DataView(buffer);
  return view.getUint32(0, true) === 0x46546c67 && view.getUint32(8, true) === buffer.byteLength;
}

async function openStore(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(STORE);
  } catch {
    return null;
  }
}

interface Downloaded {
  buffer: ArrayBuffer;
  lastModified: string;
}

async function download(url: string, keeping: boolean, { onProgress, signal, bytes }: ModelFileOptions): Promise<Downloaded> {
  // when we keep our own copy, the browser need not keep a second one
  const res = await fetch(url, { signal, cache: keeping ? "no-store" : "default" });
  if (!res.ok) throw new Error(`The 3D model could not be downloaded (${res.status})`);
  const total = Number(res.headers.get("content-length")) || bytes || 0;
  let buffer: ArrayBuffer;
  if (!res.body) {
    buffer = await res.arrayBuffer();
  } else {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(total ? Math.min(0.999, loaded / total) : 0);
    }
    const all = new Uint8Array(loaded);
    let at = 0;
    for (const chunk of chunks) {
      all.set(chunk, at);
      at += chunk.byteLength;
    }
    buffer = all.buffer;
  }
  if (!isWholeGlb(buffer)) throw new Error("The 3D model file arrived incomplete");
  onProgress?.(1);
  return { buffer, lastModified: res.headers.get("last-modified") ?? "" };
}

/** One more try before giving up: a dropped connection is usually gone a second later. */
async function downloadTwice(url: string, keeping: boolean, options: ModelFileOptions): Promise<Downloaded> {
  try {
    return await download(url, keeping, options);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    if (options.signal?.aborted) throw error;
    return download(url, keeping, options);
  }
}

async function save(store: Cache, url: string, got: Downloaded): Promise<void> {
  try {
    // the Response takes its own copy of the bytes here and now, before the loader starts working on them
    const copy = new Response(got.buffer, {
      headers: {
        "content-type": "model/gltf-binary",
        "content-length": String(got.buffer.byteLength),
        "last-modified": got.lastModified,
      },
    });
    await store.put(url, copy);
    setSaved(nameOf(url), true);
  } catch {
    setSaved(nameOf(url), false); // no room: it downloads again next time
  }
}

const checked = new Set<string>();

function checkForNewer(store: Cache, url: string, saved: Headers): void {
  if (checked.has(url)) return;
  checked.add(url);
  setTimeout(async () => {
    try {
      const head = await fetch(url, { method: "HEAD", cache: "no-store" });
      if (!head.ok) return;
      const modified = head.headers.get("last-modified");
      const length = head.headers.get("content-length");
      const changed = modified ? modified !== saved.get("last-modified") : !!length && length !== saved.get("content-length");
      if (changed) await save(store, url, await download(url, true, {}));
    } catch {
      /* offline: the copy on the device stays */
    }
  }, CHECK_AFTER_MS);
}

/** The bytes of a model: from the device when it has them, otherwise downloaded and kept. */
export async function loadModelFile(url: string, options: ModelFileOptions = {}): Promise<ModelFile> {
  const store = await openStore();
  if (store && !options.fresh) {
    try {
      const hit = await store.match(url);
      if (hit) {
        const buffer = await hit.arrayBuffer();
        if (isWholeGlb(buffer)) {
          setSaved(nameOf(url), true);
          checkForNewer(store, url, hit.headers);
          return { buffer, fromDevice: true };
        }
        await store.delete(url);
      }
    } catch {
      /* unreadable: download it again */
    }
  }
  setSaved(nameOf(url), false);
  if (options.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  options.onProgress?.(0); // a real download starts: the page shows its loading bar
  const got = await downloadTwice(url, !!store, options);
  if (store) void save(store, url, got);
  return { buffer: got.buffer, fromDevice: false };
}

/** Drops a copy that could not be used. */
export async function forgetModelFile(url: string): Promise<void> {
  setSaved(nameOf(url), false);
  try {
    await (await openStore())?.delete(url);
  } catch {
    /* nothing to drop */
  }
}

/** Downloading ahead of need is only fair on a connection that does not cost the visitor. */
export function mayFetchAhead(): boolean {
  const link = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string; effectiveType?: string } }).connection;
  if (link) return !link.saveData && link.type !== "cellular" && !/2g|3g/.test(link.effectiveType ?? "");
  // the browser does not say: computers only
  return window.matchMedia?.("(pointer: fine)").matches ?? false;
}

/** Puts the other 3D page's model on the device in the background, so going there shows no loading screen. */
export async function prefetchModelFile(url: string): Promise<void> {
  if (!mayFetchAhead()) return;
  try {
    const store = await openStore();
    if (!store || (await store.match(url))) return;
    await save(store, url, await download(url, true, {}));
  } catch {
    /* it downloads when it is needed */
  }
}
