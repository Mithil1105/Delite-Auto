import { useRef, useState } from "react";

/** A list whose filter just changed: still readable, but nothing in it can be pressed by mistake. */
export const STALE_LIST = "pointer-events-none opacity-50";

/** Always the loader of the latest render: a save that ends after the filter changed must not bring the old filter back. */
export function useLatest<T>(value: T): { readonly current: T } {
  const latest = useRef(value);
  latest.current = value;
  return latest;
}

/**
 * For lists that load by hand. The old rows stay on screen (faded) until the new ones arrive, and an answer to an
 * older filter never replaces a newer one. `begin(remembered)` returns a check to run after the answer: false means
 * a newer request has started, so drop it. `quiet` is for a reload after a delete: the rows are not faded.
 */
export function useListLoad() {
  const turn = useRef(0);
  const [busy, setBusy] = useState(false);
  const begin = (remembered: boolean, quiet = false) => {
    const mine = ++turn.current;
    if (!quiet) setBusy(!remembered);
    return () => {
      if (mine !== turn.current) return false;
      setBusy(false);
      return true;
    };
  };
  return { busy, begin };
}
