import { useEffect, useState } from "react";
import { loadCarMatIds } from "./client";

/** `ids` is null while loading. Nothing is fetched until `enabled`. */
export function useCarMatIds(enabled: boolean) {
  const [ids, setIds] = useState<number[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadCarMatIds().then(
      (value) => live && setIds(value),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, [enabled, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  return { ids: enabled ? ids : null, failed: enabled && failed, retry };
}
