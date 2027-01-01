import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { countNewEnquiries, ENQUIRIES_CHANGED } from "../../services/services/serviceService";

/** How many service enquiries nobody has looked at yet. Asked again on every page change, every minute and after a status change. */
export function useNewEnquiries(enabled: boolean): number {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () => void (document.hidden ? undefined : countNewEnquiries().then((n) => !cancelled && setCount(n)).catch(() => {}));
    load();
    const timer = setInterval(load, 60_000);
    window.addEventListener(ENQUIRIES_CHANGED, load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener(ENQUIRIES_CHANGED, load);
    };
  }, [enabled, pathname]);
  return enabled ? count : 0;
}
