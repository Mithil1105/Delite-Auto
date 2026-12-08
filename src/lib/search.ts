/** Words of a search box value, safe to place in a database filter. Every word must match, in any order. */
export function filterWords(term: string): string[] {
  return term.replace(/[,()"\\%*:]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6).map((w) => w.replace(/_/g, "\\_"));
}
