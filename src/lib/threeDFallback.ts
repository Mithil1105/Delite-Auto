/**
 * The 3D pages ("/" landing, "/product" explorer) need to download a ~30 MB model and run WebGL. When that cannot
 * work (the model fails to download or stalls, the browser has no WebGL, the graphics context is lost for good)
 * the visitor is sent to the classic home page, /store (the home page `main` serves at "/"), and the 3D pages are
 * left alone for a while so the store behaves like the plain store: "/" and "/product" go straight to /store and
 * 3D links are left out of the store's menu.
 *
 * The state is one timestamp in localStorage so every tab agrees. It expires by itself (HOLD_MS), so a bad
 * connection does not shut 3D out for good. Adding `?retry3d` to the address (`/?retry3d`) clears it at once.
 * Plain module on purpose: both the 3D bundle and the store import it, and it pulls in nothing else.
 */

/** The classic home page: Home.tsx, routed at /store (see src/App.tsx). */
export const CLASSIC_HOME = "/store";
/** How long 3D stays off after a failure. */
export const HOLD_MS = 10 * 60 * 1000;

const KEY = "delite:3d-unavailable";

export function is3DUnavailable(now: number = Date.now()): boolean {
  try {
    const since = Number(window.localStorage.getItem(KEY));
    return since > 0 && now >= since && now - since < HOLD_MS;
  } catch {
    return false; // storage blocked: every visit just tries 3D again
  }
}

export function mark3DUnavailable(now: number = Date.now()): void {
  try {
    window.localStorage.setItem(KEY, String(now));
  } catch {
    /* storage blocked: the redirect below still happens for this visit */
  }
}

export function clear3DUnavailable(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

/** True for the 3D page addresses ("/" and "/product"). */
export const is3DPath = (pathname: string): boolean => {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === "/" || p === "/product";
};

/**
 * Called before a 3D page is loaded. Returns true when the visitor is being sent to the classic home page
 * (nothing of the 3D page should render). `?retry3d` clears the hold and lets the 3D page load.
 */
export function redirectIfUnavailable(loc: Pick<Location, "pathname" | "search" | "replace"> = window.location): boolean {
  if (!is3DPath(loc.pathname)) return false;
  if (new URLSearchParams(loc.search).has("retry3d")) {
    clear3DUnavailable();
    return false;
  }
  if (!is3DUnavailable()) return false;
  loc.replace(CLASSIC_HOME);
  return true;
}

/** The 3D page gave up: remember it and open the classic home page (replacing this page in the history). */
export function fallBackToClassicHome(reason: string): void {
  console.warn(`[3d] not available (${reason}), opening the classic home page`);
  mark3DUnavailable();
  window.location.replace(CLASSIC_HOME);
}
