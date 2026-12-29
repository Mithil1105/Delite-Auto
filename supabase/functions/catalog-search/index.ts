// supabase/functions/catalog-search/index.ts
//
// GET /functions/v1/catalog-search -> { at, names, items } for the search bar and the shop's filters (public data only).
// A copy is kept in Storage, so almost every visitor gets it without a call to Odoo.
// See Documentations MD/search-speed.md.

import { createClient } from "npm:@supabase/supabase-js@2";
import { getOdooConfig, type OdooConfig } from "../_shared/odoo/client.ts";
import { buildSearchIndex, searchIndexAge, type SearchIndex } from "../_shared/odoo/searchIndex.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "7200",
};
const BUCKET = "product-media";
const PATH = "search-index/v2.json";

let held: SearchIndex | null = null;
let building: Promise<SearchIndex> | null = null;

function storage() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return url && key ? createClient(url, key).storage.from(BUCKET) : null;
}

/** The stored copy, or null. A Storage problem must never stop the search bar. */
async function readStored(): Promise<SearchIndex | null> {
  try {
    const { data } = (await storage()?.download(PATH)) ?? { data: null };
    const index = data ? (JSON.parse(await data.text()) as SearchIndex) : null;
    return index && typeof index.at === "number" && Array.isArray(index.items) && index.names ? index : null;
  } catch (err) {
    console.error("[catalog-search] stored copy unreadable", err instanceof Error ? err.message : err);
    return null;
  }
}

function rebuild(config: OdooConfig): Promise<SearchIndex> {
  building ??= (async () => {
    const index = await buildSearchIndex(config);
    held = index;
    inBackground((async () => {
      const result = await storage()?.upload(PATH, new Blob([JSON.stringify(index)], { type: "application/json" }), { contentType: "application/json", cacheControl: "0", upsert: true });
      if (result?.error) console.error("[catalog-search] copy not stored", result.error.message);
    })());
    return index;
  })().finally(() => {
    building = null;
  });
  return building;
}

function inBackground(work: Promise<unknown>): void {
  const safe = work.catch((err) => console.error("[catalog-search] background work failed", err instanceof Error ? err.message : err));
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil?.(safe);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const config = getOdooConfig();
  if (!config) return json({ error: "Catalog not configured" }, 501);

  try {
    if (searchIndexAge(held?.at, Date.now()) !== "fresh") {
      const stored = await readStored();
      if (stored && stored.at > (held?.at ?? 0)) held = stored;
    }
    const age = searchIndexAge(held?.at, Date.now());
    if (age === "old") inBackground(rebuild(config));
    const index = held && age !== "expired" ? held : await rebuild(config);
    return json(index);
  } catch (err) {
    console.error("[catalog-search]", err instanceof Error ? err.message : err);
    return json({ error: "Search temporarily unavailable" }, 502);
  }
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS_HEADERS } });
}
