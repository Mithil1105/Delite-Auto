import { fastPhoto } from "./photo";
import { matchesSearch, searchWords } from "../../supabase/functions/_shared/search";

export interface Searchable {
  name: string;
  skus: string[];
}

/** Lower is better: the name starts with the typed text, then words that start with it, then the rest. */
function rank(name: string, words: string[], typed: string): number {
  const lower = name.toLowerCase();
  if (lower.startsWith(typed)) return 0;
  const starts = lower.split(/[^a-z0-9]+/);
  return 1 + words.filter((w) => !starts.some((s) => s.startsWith(w))).length;
}

/** Searches a list held in the browser. It matches exactly what the server's search matches (`_shared/search.ts`). */
export function searchProducts<T extends Searchable>(list: T[], query: string, limit: number): { items: T[]; total: number } {
  const words = searchWords(query);
  const typed = words.join(" ");
  const found = list.filter((p) => matchesSearch([p.name, ...p.skus], query));
  const ranks = new Map(found.map((p) => [p, rank(p.name, words, typed)]));
  // sort() keeps the list's own order between equals.
  return { items: [...found].sort((a, b) => ranks.get(a)! - ranks.get(b)!).slice(0, limit), total: found.length };
}

/** The small version of a catalog-media photo, for the 44 px picture in the search list. */
export const smallPhoto = (url: string | null): string | null => fastPhoto(url, "image_128");
