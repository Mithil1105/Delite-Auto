// supabase/functions/catalog-bestsellers/index.ts
//
// GET /functions/v1/catalog-bestsellers -> { ids: number[], days: number }
//
// The listed products that sell the most in Odoo, best first, for "Trending products" when the admin
// switches it to automatic. Only the ranking is returned, never quantities or money: this is public.
// The Odoo API user needs read access to Sales (sale.report). See Documentations MD/trending-products.md.

import { getOdooConfig, odooExecuteKw, odooSearchRead } from "../_shared/odoo/client.ts";
import { CATALOG_ELIGIBILITY_DOMAIN } from "../_shared/odoo/catalog.ts";
import { findBestSellers, type SalesGroup } from "../_shared/odoo/bestsellers.ts";
import { retry429 } from "../_shared/odoo/retry.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "7200",
};

// How long a change in sales can take to reorder the rail.
const CACHE_TTL_MS = 15 * 60 * 1000;
let responseCache: { expiresAt: number; body: string } | null = null;

const RESPONSE_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "Cache-Control": "public, max-age=900",
  ...CORS_HEADERS,
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

  const config = getOdooConfig();
  if (!config) return json({ error: "Catalog not configured" }, 501);

  if (responseCache && responseCache.expiresAt > Date.now()) {
    return new Response(responseCache.body, { status: 200, headers: RESPONSE_HEADERS });
  }

  try {
    const listed = await retry429(() =>
      odooSearchRead<{ id: number }>(config, "product.template", CATALOG_ELIGIBILITY_DOMAIN, ["id"], { limit: 5000 })
    );
    const result = await findBestSellers(
      listed.map((t) => t.id),
      (domain) =>
        retry429(() =>
          odooExecuteKw<SalesGroup[]>(config, "sale.report", "read_group", [domain, ["product_uom_qty:sum"], ["product_tmpl_id"]], { lazy: false })
        )
    );

    const body = JSON.stringify(result);
    responseCache = { expiresAt: Date.now() + CACHE_TTL_MS, body };
    return new Response(body, { status: 200, headers: RESPONSE_HEADERS });
  } catch (err) {
    console.error("[catalog-bestsellers]", err instanceof Error ? err.message : err);
    return json({ error: "Best sellers temporarily unavailable" }, 502);
  }
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS_HEADERS } });
}
