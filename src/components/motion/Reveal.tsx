import { useEffect, useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import clsx from "clsx";

/**
 * Fades + lifts its children into place the first time they scroll into view. The animation itself
 * lives in CSS (`.reveal` / `.is-visible` in src/index.css) so it's compositor-only (opacity +
 * transform) and switched off by `prefers-reduced-motion`. `delay` (ms) staggers siblings.
 *
 * Content that is already on screen when it mounts is simply there: fading it in would only make the page
 * feel slow. Browsers without IntersectionObserver show everything immediately.
 */
export function Reveal({
  children,
  delay = 0,
  as: Tag = "div",
  className,
}: {
  children: ReactNode;
  delay?: number;
  as?: ElementType;
  className?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [instant, setInstant] = useState(() => typeof IntersectionObserver === "undefined");

  // Runs before the first paint.
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (box && box.top < window.innerHeight && box.bottom >= 0) setInstant(true);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible || instant) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px 40px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible, instant]);

  return (
    <Tag ref={ref} className={clsx(!instant && "reveal", visible && "is-visible", className)} style={delay && !instant ? { ["--reveal-delay" as string]: `${delay}ms` } : undefined}>
      {children}
    </Tag>
  );
}

/** Stagger helper for grid items: a short, capped delay per column position so long lists don't wait. */
export const staggerDelay = (index: number, maxSteps = 6) => (index % maxSteps) * 25;
