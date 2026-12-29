// The exact calls an approved dealer product makes to Odoo, against a stand-in for Odoo's JSON-RPC endpoint.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OdooDealerPort } from "./odooPort.ts";
import type { NewOdooProduct } from "./ports.ts";

type Call = { model: string; method: string; args: unknown[] };
let calls: Call[];
let answer: (c: Call) => unknown;

beforeEach(() => {
  calls = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const { service, args } = JSON.parse(init.body).params;
    if (service === "common") return new Response(JSON.stringify({ result: 7 }));
    const call = { model: args[3], method: args[4], args: args[5] };
    calls.push(call);
    try {
      return new Response(JSON.stringify({ result: answer(call) }));
    } catch (e) {
      return new Response(JSON.stringify({ error: { message: (e as Error).message } }));
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

const port = () => new OdooDealerPort({ baseUrl: "https://odoo.test", database: "d", username: "u", apiKey: "k" }, "https://db.test");
const product: NewOdooProduct = { reference: "abc", internalNote: "Offered by <Apex>", name: "Mats", description: "Five mats", sellingPricePaise: 149950, sku: "S1", barcode: null, hsnCode: "8708", weightGrams: 1500, vehicle: "both", categoryIds: [25, 59], photos: ["AA", "BB", "CC"], publish: true };
const normal = (c: Call): unknown => {
  if (c.method === "check_access_rights") return true;
  if (c.method === "fields_get") return { description: {}, barcode: {}, weight: {} };
  if (c.method === "search_read") return [];
  return c.model === "product.template" ? 501 : 1;
};
const created = (model: string) => calls.filter((c) => c.method === "create" && c.model === model).map((c) => c.args[0] as Record<string, unknown>);

describe("creating an approved dealer product in Odoo", () => {
  it("sends the listing fields, skips ones this Odoo lacks, and adds the extra photos", async () => {
    answer = normal;
    expect(await port().createProduct(product)).toEqual({ templateId: 501, photosFailed: 0, published: true });
    const [t] = created("product.template");
    expect(t).toMatchObject({ name: "Mats", list_price: 1499.5, description_sale: "Five mats", sale_ok: true, is_published: true, public_categ_ids: [[6, 0, [1, 2, 25, 59]]], image_1920: "AA", default_code: "S1", weight: 1.5 });
    expect(t).not.toHaveProperty("l10n_in_hsn_code");
    expect(t).not.toHaveProperty("barcode");
    expect(t.description).toBe("<p>Offered by &lt;Apex&gt;</p><p>delite-request-abc</p>");
    expect(created("product.image").map((x) => [x.product_tmpl_id, x.image_1920])).toEqual([[501, "BB"], [501, "CC"]]);
  });

  it("returns the product an earlier try already made instead of a second one", async () => {
    answer = (c) => (c.method === "search_read" ? [{ id: 44, is_published: false }] : normal(c));
    expect(await port().createProduct(product)).toEqual({ templateId: 44, photosFailed: 0, published: false });
    expect(created("product.template")).toEqual([]);
  });

  it("reports a failed extra photo, and creates nothing without permission", async () => {
    answer = (c) => {
      if (c.model === "product.image") throw new Error("bad image");
      return normal(c);
    };
    expect((await port().createProduct(product)).photosFailed).toBe(2);
    calls = [];
    answer = (c) => (c.method === "check_access_rights" ? false : normal(c));
    await expect(port().createProduct(product)).rejects.toThrow(/not allowed to create products/);
    expect(created("product.template")).toEqual([]);
  });

  it("offers Odoo's brands and types without the vehicles or Delite's own promotions", async () => {
    answer = () => [{ id: 1, name: "CAR" }, { id: 25, name: "4N" }, { id: 59, name: "CAR MATS" }, { id: 11, name: "POPULAR" }, { id: 72, name: "Audison" }];
    expect(await port().productOptions()).toEqual({ brands: [{ id: 25, name: "4N" }], types: [{ id: 59, name: "CAR MATS" }] });
  });
});

describe("archiving a dealer product in Odoo", () => {
  it("writes the archive switch, never deletes, and stops without permission", async () => {
    answer = normal;
    await port().setProductState(501, { active: false, published: false });
    expect(calls.at(-1)).toEqual({ model: "product.template", method: "write", args: [[501], { active: false, is_published: false }] });
    calls = [];
    answer = () => false;
    await expect(port().setProductState(501, { active: false, published: false })).rejects.toThrow(/not allowed to change products/);
    expect(calls.map((c) => c.method)).toEqual(["check_access_rights"]);
  });

  it("sees archived products, and counts each undelivered order once", async () => {
    answer = () => [{ id: 501, active: false, is_published: false }];
    expect(await port().productStates([501, 502])).toEqual(new Map([[501, { active: false, published: false }]]));
    expect(JSON.stringify(calls.at(-1)!.args)).toContain('["active","in",[true,false]]');
    const line = (order: number, qty: number, delivered: number) => ({ order_id: [order, "S"], product_uom_qty: qty, qty_delivered: delivered });
    answer = () => [line(1, 2, 0), line(1, 1, 0), line(2, 1, 1), line(3, 5, 2)];
    expect(await port().openOrderCount(501)).toBe(2);
  });
});

describe("listing products for the admin", () => {
  const row = { id: 738, name: "Mats", default_code: false, list_price: 15000, active: false, is_published: false, public_categ_ids: [1, 25], product_variant_count: 1, write_date: "2026-12-29 10:00:00" };
  it("asks Odoo for the chosen state and every searched word, and reads the row", async () => {
    answer = (c) => (c.method === "search_count" ? 1 : c.model === "product.template" ? [row] : [{ id: 1, name: "CAR" }, { id: 25, name: "4N" }]);
    const { items, total } = await port().websiteProducts({ state: "archived", text: "creta mats", offset: 20, limit: 20 });
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ templateId: 738, sku: null, pricePaise: 1500000, vehicle: "car", brand: "4N", state: "archived" });
    const domain = JSON.stringify(calls.find((c) => c.method === "search_count")!.args);
    expect(domain).toContain('["active","=",false]');
    expect(domain.match(/"ilike","creta"|"ilike","mats"/g)).toHaveLength(6);
    calls = [];
    await port().websiteProducts({ state: "hidden", offset: 0, limit: 20 });
    expect(JSON.stringify(calls[0].args)).toContain('["active","=",true],["is_published","=",false]');
  });

  it("reads the whole list at once, archived ones and the SKUs of variants too", async () => {
    answer = (c) => (c.model === "product.template" ? [row] : c.model === "product.product" ? [{ product_tmpl_id: [738, "Mats"], default_code: "M-RED" }, { product_tmpl_id: [738, "Mats"], default_code: "M-BLUE" }] : [{ id: 25, name: "4N" }]);
    expect(await port().allWebsiteProducts()).toMatchObject([{ templateId: 738, state: "archived", variantSkus: "M-RED M-BLUE" }]);
    expect(JSON.stringify(calls.find((c) => c.model === "product.template")!.args)).toContain('["active","in",[true,false]]');
    answer = (c) => (c.model === "product.template" ? Array.from({ length: 5001 }, () => row) : []);
    expect(await port().allWebsiteProducts()).toBeNull();
  });
});
