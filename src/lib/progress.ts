import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * One counter for "something is loading", read by <TopProgressBar/>. Every network request is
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
