// supabase/functions/catalog-vehicles/index.ts
//
// GET /functions/v1/catalog-vehicles
//
// Every listed product's name (plus its Odoo CAR/BIKE tags and "Model" attribute values), so the
// storefront can work out which vehicles actually have products. Names only: the catalogue list
// endpoint returns 60 full products at a time, which is far too slow for building dropdowns.
// The matching rules live in the website (src/lib/vehicles/), so changing them needs no deploy here.
// See Documentations MD/vehicle-finder.md.

import { getOdooConfig, odooSearchRead } from "../_shared/odoo/client.ts";
import { CATALOG_ELIGIBILITY_DOMAIN, FITMENT_ATTRIBUTE_ID, VEHICLE_TYPE_CATEGORY_IDS } from "../_shared/odoo/catalog.ts";
import { retry429 } from "../_shared/odoo/retry.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "7200",
};

// Five minutes: how long a newly listed product can take to show up in the finder.
const CACHE_TTL_MS = 5 * 60 * 1000;
let responseCache: { expiresAt: number; body: string } | null = null;

const RESPONSE_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "Cache-Control": "public, max-age=300",
  ...CORS_HEADERS,
};

interface TemplateRow {
  id: number;
  name: string;
  public_categ_ids?: number[];
}

interface ModelValueRow {
  product_tmpl_id: [number, string] | false;
  product_attribute_value_id: [number, string] | false;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

  const config = getOdooConfig();
  if (!config) return json({ error: "Catalog not configured" }, 501);

  if (responseCache && responseCache.expiresAt > Date.now()) {
    return new Response(responseCache.body, { status: 200, headers: RESPONSE_HEADERS });
  }

  try {
    const templates = await retry429(() =>
      odooSearchRead<TemplateRow>(config, "product.template", CATALOG_ELIGIBILITY_DOMAIN, ["id", "name", "public_categ_ids"], {
        order: "id asc",
        limit: 5000,
      })
    );
    const modelValues = await retry429(() =>
      odooSearchRead<ModelValueRow>(
        config,
        "product.template.attribute.value",
        [["attribute_id", "=", FITMENT_ATTRIBUTE_ID]],
        ["product_tmpl_id", "product_attribute_value_id"],
        { limit: 10000 }
      )
    );

    const modelsById = new Map<number, string[]>();
    for (const row of modelValues) {
      if (!row.product_tmpl_id || !row.product_attribute_value_id) continue;
      const id = row.product_tmpl_id[0];
      modelsById.set(id, [...(modelsById.get(id) ?? []), row.product_attribute_value_id[1]]);
    }

    const products = templates.map((t) => {
      const categories = t.public_categ_ids ?? [];
      return {
        id: t.id,
        name: t.name,
        types: (["car", "bike"] as const).filter((type) => categories.includes(VEHICLE_TYPE_CATEGORY_IDS[type])),
        models: modelsById.get(t.id) ?? [],
      };
    });

    const body = JSON.stringify({ products });
    responseCache = { expiresAt: Date.now() + CACHE_TTL_MS, body };
    return new Response(body, { status: 200, headers: RESPONSE_HEADERS });
  } catch (err) {
    console.error("[catalog-vehicles]", err instanceof Error ? err.message : err);
    return json({ error: "Vehicle list temporarily unavailable" }, 502);
  }
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS_HEADERS } });
}
