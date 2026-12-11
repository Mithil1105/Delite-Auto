import { useEffect } from "react";

/**
 * The 3D landing page ("/") is a separate page load, not a route of this router. If a client-side
 * link ever lands on it, reload the same URL so the landing is served instead of the store.
 */
export function HardRedirect() {
  useEffect(() => {
    window.location.replace(window.location.pathname + window.location.search + window.location.hash);
  }, []);
  return null;
}
