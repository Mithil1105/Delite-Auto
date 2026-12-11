import { useEffect, useState } from "react";
import { chooseTrendingIds, loadBestSellers, type TrendingContent } from "../lib/trending/trending";

/** The ids the website's Trending rail shows, best first. Null while loading. */
export function useTrendingIds(content: TrendingContent | undefined, loading = false): number[] | null {
  const auto = content?.mode === "auto";
  const [bestSellers, setBestSellers] = useState<number[] | null>(null);

  useEffect(() => {
    if (!auto) return;
    let live = true;
    loadBestSellers().then((ids) => live && setBestSellers(ids));
    return () => {
      live = false;
    };
  }, [auto]);

  return loading ? null : chooseTrendingIds(content, bestSellers);
}
