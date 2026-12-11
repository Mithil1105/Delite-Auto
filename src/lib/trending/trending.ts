/**
 * Which products "Trending" shows: the admin's own list, or Odoo's best sellers when the admin has
 * switched Merchandising → Trending to automatic. See Documentations MD/trending-products.md.
 */
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";

export type TrendingMode = "manual" | "auto";

/** The "trending" section of the merchandising CMS page. */
export interface TrendingContent {
  productIds?: number[];
  /** Missing (everything saved before this existed) means hand-picked. */
  mode?: TrendingMode;
}

export interface BestSellers {
  ids: number[];
  /** How far back Odoo's sales were counted. */
  days: number;
}

export async function fetchBestSellers(): Promise<BestSellers> {
  const res = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/catalog-bestsellers`, {
    headers: { Authorization: `Bearer ${SUPABASE_KEY}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`catalog-bestsellers ${res.status}`);
  return (await res.json()) as BestSellers;
}

let shared: Promise<number[]> | null = null;

/** For the website: one request per visit, and an empty list rather than an error. */
export function loadBestSellers(): Promise<number[]> {
  shared ??= fetchBestSellers().then(
    (result) => result.ids,
    () => {
      shared = null;
      return [];
    }
  );
  return shared;
}

/**
 * `bestSellers` is null until loaded, and so is the answer. With no best sellers (nothing sold, or
 * Odoo unreachable) automatic mode shows the hand-picked list instead of an empty rail.
 */
export function chooseTrendingIds(content: TrendingContent | undefined, bestSellers: number[] | null): number[] | null {
  const manual = content?.productIds ?? [];
  if (content?.mode !== "auto") return manual;
  if (bestSellers === null) return null;
  return bestSellers.length > 0 ? bestSellers : manual;
}
