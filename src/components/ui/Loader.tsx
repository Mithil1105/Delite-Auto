import { useEffect, useState, useSyncExternalStore } from "react";
import { isBusy, subscribeActivity } from "../../lib/progress";

/** Thin animated bar at the top of the window while anything is loading or saving. Waits a moment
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
    <div className="top-progress" role="progressbar" aria-label="Loading">
      <span />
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
  // The thin top bar would be a second animation next to the ring, so it hides while a splash is up.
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

/** The brand loading animation: the "D" inside a spinning ring. */
export function LoaderMark({ className = "" }: { className?: string }) {
  return (
    <div className={`splash-mark ${className}`} aria-hidden>
      <span />
      <b>D</b>
    </div>
  );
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
