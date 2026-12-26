/** Empty boxes and extra spaces are not a change: "" , null and undefined all mean "nothing here". */
function clean(value: unknown): unknown {
  if (typeof value === "string") return value.trim() || undefined;
  if (value === null) return undefined;
  if (value instanceof Set) return [...value].sort();
  if (Array.isArray(value)) return value.map((v) => clean(v) ?? null);
  if (typeof value === "object" && value) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)] as const).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));
  return value;
}

/** True when a form holds something different from what is saved. Save buttons stay grey until then. */
export const formChanged = (now: unknown, saved: unknown): boolean => JSON.stringify(clean(now)) !== JSON.stringify(clean(saved));
