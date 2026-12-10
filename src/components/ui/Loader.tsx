import { useEffect, useState, useSyncExternalStore } from "react";
import { isBusy, subscribeActivity } from "../../lib/progress";

/** Small loading animation at the top of the window while anything is loading or saving. Waits a moment
 * before appearing so instant (cached) responses don't make it flicker. */
export function TopProgressBar() {
  const busy = useSyncExternalStore(subscribeActivity, isBusy, () => false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(busy), busy ? 120 : 200);
    return () => window.clearTimeout(timer);
  }, [busy]);
  if (!visible) return null;
  return (
    <LoaderChip />
  );
}

/** The loading animation as a small tag at the top of the window, for route changes and saves. */
export function LoaderChip() {
  return (
    <div className="loader-chip" role="progressbar" aria-label="Loading">
      <LoaderMark />
    </div>
  );
}

/** Whole-window loading screen shown while a portal opens. Looks the same as the pre-JavaScript
 * screen in index.html / dealer.html, so the two read as one continuous animation. */
export function SplashLoader({ label = "Loading…", title = "Delite Auto" }: { label?: string; title?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);
  // The thin top bar would be a second animation next to the splash one, so it hides while a splash is up.
  useEffect(() => {
    document.body.classList.add("has-splash");
    return () => document.body.classList.remove("has-splash");
  }, []);
  return (
    <div className="splash" role="status">
      <LoaderMark />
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

/** The same animation, small enough to sit inside a button or a line of text. */
export function InlineLoader() {
  return <LoaderMark className="delite-loader-inline" />;
}

/** The brand animation with a label, for a page, panel, table cell or section. */
export function Loader({ label = "Loading…", className = "py-6" }: { label?: string; className?: string }) {
  return (
    <div role="status" className={`flex flex-col items-center justify-center gap-3 text-[13.5px] text-steel-500 ${className}`}>
      <LoaderMark className="loader-mark" />
      <span>{label}</span>
    </div>
  );
}

/** Centred spinner for a whole page or route. */
export function PageLoader({ label }: { label?: string }) {
  return <Loader label={label} className="min-h-[50vh] w-full" />;
}
