import { useEffect, useState } from "react";
import { loadVehicleIndex } from "./client";
import type { VehicleIndex } from "./match";

/** `index` is null while loading. Nothing is fetched until `enabled`. */
export function useVehicleIndex(enabled = true) {
  const [index, setIndex] = useState<VehicleIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadVehicleIndex().then(
      (value) => live && setIndex(value),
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

  return { index, failed, retry };
}
