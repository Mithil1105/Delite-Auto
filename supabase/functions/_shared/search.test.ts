import { describe, expect, it } from "vitest";
import { buildCatalogDomain } from "./odoo/catalog.ts";
import { matchesSearch } from "./search.ts";

describe("search rule", () => {
  it("ignores case and word order, and needs every word", () => {
    const fields = ["Premium LED Headlight for Activa", "LED-H4-01"];
    expect(matchesSearch(fields, "activa led")).toBe(true);
    expect(matchesSearch(fields, "  HEADLIGHT   premium ")).toBe(true);
    expect(matchesSearch(fields, "h4-01 activa")).toBe(true);
    expect(matchesSearch(fields, "led jupiter")).toBe(false);
    expect(matchesSearch(fields, "")).toBe(true);
  });

  it("asks Odoo for every word across name, product SKU and variant SKU", () => {
    const base = buildCatalogDomain({ offset: 0, limit: 1 });
    expect(buildCatalogDomain({ q: "Seat Cover", offset: 0, limit: 1 }).slice(base.length)).toEqual([
      "|", "|", ["name", "ilike", "seat"], ["default_code", "ilike", "seat"], ["product_variant_ids.default_code", "ilike", "seat"],
      "|", "|", ["name", "ilike", "cover"], ["default_code", "ilike", "cover"], ["product_variant_ids.default_code", "ilike", "cover"],
    ]);
  });
});
