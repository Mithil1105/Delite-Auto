import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";

/** Waits shorter than this show no animation at all, so quick loads don't flash. */
export const LOADER_DELAY_MS = 300;

// Loaders on screen, in the order they take the stage. Only the first one animates.
let stage: symbol[] = [];
const watchers = new Set<() => void>();
const watch = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };
const setStage = (next: symbol[]) => { stage = next; watchers.forEach((fn) => fn()); };

function useOnlyOne(ready: boolean, first = false): boolean {
  const [id] = useState(() => Symbol("loader"));
  useLayoutEffect(() => {
    if (!ready) return;
    setStage(first ? [id, ...stage] : [...stage, id]);
    return () => setStage(stage.filter((x) => x !== id));
  }, [id, ready, first]);
  return useSyncExternalStore(watch, () => stage[0] === id, () => false);
}

/** Whole-window loading screen shown while a portal opens. Looks the same as the pre-JavaScript
 * screen in index.html / dealer.html, so the two read as one continuous animation. */
export function SplashLoader({ label = "Loading…", title = "Delite Auto" }: { label?: string; title?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);
  const shown = useOnlyOne(true, true);
  return (
    <div className="splash" role="status">
      <LoaderMark className={shown ? "" : "invisible"} />
      <p className="splash-title">{title}</p>
      <p className="splash-label">{label}</p>
      {slow && (
        <p className="splash-slow">
          This is taking longer than usual.{" "}
          <button type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </p>
      )}
    </div>
  );
}

/** The brand loading animation: "Delite" being written. Every loader in the website is this one image
 * (transparent animated WebP made from the supplied video), with a still logo for reduced motion. */
export function LoaderMark({ className = "" }: { className?: string }) {
  return (
    <picture className={`delite-loader ${className}`} aria-hidden>
      <source media="(prefers-reduced-motion: reduce)" srcSet="/images/brand/delite-loader-still.png" />
      <img src="/images/brand/delite-loader.webp" alt="" width={330} height={135} />
    </picture>
  );
}

/** Loading inside a card, table, panel or dialog: quiet text only, so a screen full of cards never fills
 * up with animations. */
export function Loader({ label = "Loading…", className = "py-6" }: { label?: string; className?: string }) {
  return (
    <div role="status" className={`text-center text-[13.5px] text-steel-500 ${className}`}>
      {label}
    </div>
  );
}

/** Loading a whole page or route: the brand animation. It appears only if the wait lasts. */
export function PageLoader({ label = "Loading…" }: { label?: string }) {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), LOADER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const shown = useOnlyOne(waited);
  return (
    <div role="status" data-page-loading className={`flex min-h-[50vh] w-full flex-col items-center justify-center gap-3 text-[13.5px] text-steel-500 ${shown ? "" : "invisible"}`}>
      <LoaderMark className="loader-mark" />
      <span>{label}</span>
    </div>
  );
}
