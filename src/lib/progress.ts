import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * One counter for "something is loading", kept for anything that needs to know. Every network request is
 * counted by wrapping `fetch` (supabase-js and the catalogue both look `fetch` up per call), and
 * page code downloads are counted by `lazyPage`. See Documentations MD/loading-and-caching.md.
 */
let active = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const subscribeActivity = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const isBusy = () => active > 0;

export function beginActivity(): () => void {
  active += 1;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    active -= 1;
    emit();
  };
}

// Background chatter the visitor isn't waiting for.
const SILENT = /analytics-track/;

let installed = false;
export function trackFetchActivity(): void {
  if (installed || typeof window === "undefined" || !window.fetch) return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (SILENT.test(url)) return original(input, init);
    const done = beginActivity();
    return original(input, init).finally(done);
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): LazyExoticComponent<T> {
  return lazy(() => {
    const done = beginActivity();
    return load().finally(done);
  });
}

/**
 * Download page code quietly once the browser is idle, so the next click opens at once instead of
 * pausing for the download. Skipped on Data Saver / slow connections. Runs one at a time and never
 * shows the progress bar (nobody is waiting for these). See Documentations MD/site-wide-speed.md.
 */
export function prefetchIdle(loaders: Array<() => Promise<unknown>>): void {
  if (typeof window === "undefined") return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || (conn?.effectiveType && /(^|-)2g$/.test(conn.effectiveType))) return;
  const idle = (run: () => void) => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(run, { timeout: 4000 });
    else setTimeout(run, 1500);
  };
  const start = () => {
    let i = 0;
    const next = () => {
      if (i >= loaders.length) return;
      const load = loaders[i++];
      load().catch(() => undefined).finally(() => idle(next));
    };
    idle(next);
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}
