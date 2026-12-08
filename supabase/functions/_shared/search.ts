// The one search rule for the app: case does not matter, every typed word must be found, in any order.

/** The words of a search box value, lower-cased. Capped so a pasted paragraph can't build a huge query. */
export function searchWords(term: string | null | undefined): string[] {
  return (term ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
}

/** True when every word of `term` appears in at least one of the fields. An empty term matches everything. */
export function matchesSearch(fields: (string | null | undefined)[], term: string | null | undefined): boolean {
  const haystack = fields.map((f) => (f ?? "").toLowerCase());
  return searchWords(term).every((word) => haystack.some((f) => f.includes(word)));
}
