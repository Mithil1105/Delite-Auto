import { clearPrivateReads, readPrivate, writePrivate } from "../../lib/sessionReadCache";
import { dealerApi, type SearchIndexProduct } from "./dealerApi";
import { isDealerPreview, onDataChanged } from "./transport";

// This dealer's own products and prices, held in the browser so the search bar answers at once.
// Private: memory and sessionStorage only, and wiped at sign-out by sessionReadCache.
// See Documentations MD/search-speed.md.

const PREFIX = "dealer-search:";
const FRESH_MS = 2 * 60_000;

interface Held {
  at: number;
  items: SearchIndexProduct[];
}

const loading = new Map<string, Promise<SearchIndexProduct[]>>();
let version = 0;
// Delite changed this dealer's products or prices.
onDataChanged(() => {
  version += 1;
  loading.clear();
  clearPrivateReads(PREFIX);
});

const keyOf = (dealerId: string) => `${PREFIX}${isDealerPreview() ? "preview:" : ""}${dealerId}`;

/** What is held now, if anything. */
export const heldSearchIndex = (dealerId: string): SearchIndexProduct[] | null => readPrivate<Held>(keyOf(dealerId))?.items ?? null;

/** Loads the list when there is none, or when it is a few minutes old. */
export function loadSearchIndex(dealerId: string): Promise<SearchIndexProduct[]> {
  const key = keyOf(dealerId);
  const held = readPrivate<Held>(key);
  if (held && Date.now() - held.at < FRESH_MS) return Promise.resolve(held.items);
  let pending = loading.get(key);
  if (!pending) {
    const started = version;
    const request = dealerApi.searchIndex().then(({ items }) => {
      if (started === version) writePrivate(key, { at: Date.now(), items } satisfies Held);
      return items;
    });
    const done = () => {
      if (loading.get(key) === request) loading.delete(key);
    };
    request.then(done, done);
    loading.set(key, request);
    pending = request;
  }
  return pending;
}
