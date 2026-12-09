// Price import and the other bulk price changes: they must cost the same number of database calls
// whether the file has 50 rows or 5,000, and save nothing when something is wrong. A real 422-row import
// once ran out of time because it saved one row at a time (see Documentations MD/dealer-price-import-speed.md).

import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "./memory.ts";
import type { NewRule } from "./ports.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };

let repo: MemoryRepo;
let odoo: FakeOdoo;
let calls: Map<string, number>;
let engine: ReturnType<typeof createDealerEngine>;

const admin = <T = any>(action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<T>;
const total = () => [...calls.values()].reduce((sum, n) => sum + n, 0);
const count = (method: string) => calls.get(method) ?? 0;

/** The repo, counting every call the engine makes to it. */
function counted(inner: MemoryRepo): MemoryRepo {
  return new Proxy(inner, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.set(String(prop), (calls.get(String(prop)) ?? 0) + 1);
        return value.apply(target, args);
      };
    },
  });
}

function addProducts(n: number): number[] {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    odoo.products.push({ templateId: 20000 + i, name: `Bulk product ${i}`, sku: `BULK-${i}`, category: "Bulk", publicPrice: 500, published: true, variants: [{ variantId: 200000 + i, sku: `BULK-${i}`, attrs: [] }] });
    ids.push(200000 + i);
  }
  return ids;
}
const sheet = (ids: number[], price = (i: number) => 100 + i) => ["id,price", ...ids.map((id, i) => `${id},${price(i)}.00`)].join("\n");
const newDealer = async (name: string) => (await admin("dealers.create", { displayName: name, legalName: `${name} Ltd`, contactEmail: `${name.toLowerCase()}@x.test` })).dealer as { id: string };

beforeEach(() => {
  calls = new Map();
  const inner = new MemoryRepo(undefined, () => new Date("2026-12-09T10:00:00.000Z"));
  repo = inner;
  odoo = new FakeOdoo();
  engine = createDealerEngine({ repo: counted(inner), odoo, auth: new FakeAuth(), notifier: new RecordingNotifier(), now: () => new Date("2026-12-09T10:00:00.000Z"), random: () => 0.5 });
});

describe("import file", () => {
  it("costs the same number of database calls for 600 rows as for 20", async () => {
    const ids = addProducts(600);
    const small = await newDealer("Small");
    const big = await newDealer("Big");

    calls.clear();
    await admin("prices.importCommit", { dealerId: small.id, csv: sheet(ids.slice(0, 20)), skipInvalid: false });
    const smallTotal = total();
    expect(count("saveDraftBatch")).toBe(1);

    calls.clear();
    const res = await admin("prices.importCommit", { dealerId: big.id, csv: sheet(ids), skipInvalid: false });
    expect(res).toMatchObject({ drafted: 600, assigned: 600 });
    expect(total()).toBe(smallTotal);
    expect(count("saveDraftBatch")).toBe(1);
    expect(count("insertRule")).toBe(0);
    expect(count("upsertAccess")).toBe(0);
    expect(count("listAccess")).toBeLessThanOrEqual(1);
  });

  it("assigns the products and saves every price as a draft", async () => {
    const ids = addProducts(5);
    const d = await newDealer("Apex");
    await admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids), skipInvalid: false });
    expect((await repo.listAccess(d.id)).map((a) => a.odoo_variant_id).sort()).toEqual(ids);
    const drafts = await repo.listRules(d.id, { statuses: ["draft"] });
    expect(drafts.map((r) => r.unit_price_paise).sort((x, y) => x - y)).toEqual([10000, 10100, 10200, 10300, 10400]);
    expect(await repo.listRules(d.id, { statuses: ["active"] })).toEqual([]);
  });

  it("replaces the earlier draft and leaves the published price alone", async () => {
    const ids = addProducts(3);
    const d = await newDealer("Apex");
    await admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids), skipInvalid: false });
    await admin("prices.publish", { dealerId: d.id });
    await admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids, () => 250), skipInvalid: false });
    await admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids, () => 300), skipInvalid: false });
    expect((await repo.listRules(d.id, { statuses: ["draft"] })).map((r) => r.unit_price_paise)).toEqual([30000, 30000, 30000]);
    expect((await repo.listRules(d.id, { statuses: ["active"] })).map((r) => r.unit_price_paise).sort()).toEqual([10000, 10100, 10200]);
  });

  it("assigns a product with two quantity tiers once", async () => {
    const [id] = addProducts(1);
    const d = await newDealer("Apex");
    await admin("prices.importCommit", { dealerId: d.id, csv: `id,price,tier\n${id},500,1\n${id},450,10`, skipInvalid: false });
    expect(await repo.listAccess(d.id)).toHaveLength(1);
    expect((await repo.listRules(d.id, { statuses: ["draft"] })).map((r) => [r.min_quantity, r.unit_price_paise]).sort()).toEqual([[1, 50000], [10, 45000]]);
  });

  it("saves nothing when rows have errors and skipping is off", async () => {
    const ids = addProducts(3);
    const d = await newDealer("Apex");
    const csv = `${sheet(ids)}\n999999,100`;
    const err = await admin("prices.importCommit", { dealerId: d.id, csv, skipInvalid: false }).then(() => null, (e) => e);
    expect(err).toBeInstanceOf(DealerError);
    expect(await repo.listAccess(d.id)).toEqual([]);
    expect(await repo.listRules(d.id)).toEqual([]);
    // With skipping on, the good rows go in and the bad one is counted.
    const ok = await admin("prices.importCommit", { dealerId: d.id, csv, skipInvalid: true });
    expect(ok).toMatchObject({ drafted: 3, assigned: 3, skipped: 1 });
  });

  it("writes one 'imported' activity entry", async () => {
    const ids = addProducts(10);
    const d = await newDealer("Apex");
    await admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids), skipInvalid: false });
    const entries = repo.state.audit.filter((a) => a.dealer_id === d.id && a.event_type === "price.imported");
    expect(entries).toHaveLength(1);
    expect(entries[0].new_value).toMatchObject({ rows: 10, drafted: 10, assigned: 10 });
  });

  it("accepts up to 10,000 rows and refuses more", async () => {
    const d = await newDealer("Apex");
    const rows = (n: number) => ["id,price", ...Array.from({ length: n }, (_, i) => `${300000 + i},100`)].join("\n");
    const over = await admin("prices.importPreview", { dealerId: d.id, csv: rows(10_001) });
    expect(over.fatal).toMatch(/At most 10000 rows/);
    const within = await admin("prices.importPreview", { dealerId: d.id, csv: rows(10_000) });
    expect(within.fatal).toBeNull();
    expect(within.summary.total).toBe(10_000);
  });
});

describe("the repo's batch save", () => {
  const rule = (dealerId: string, variantId: number, paise: number): NewRule => ({ dealer_id: dealerId, odoo_variant_id: variantId, min_quantity: 1, unit_price_paise: paise, currency: "INR", tax_basis: "exclusive", starts_at: null, ends_at: null, status: "draft", deal_note: null, created_by: null });

  it("is all or nothing", async () => {
    const d = await newDealer("Apex");
    const err = await repo.saveDraftBatch(d.id, { access: [], drafts: [rule(d.id, 1, 100), rule(d.id, 2, 0)] }).then(() => null, (e) => e);
    expect(err).toBeInstanceOf(DealerError);
    expect(await repo.listRules(d.id)).toEqual([]);
  });
});

describe("other bulk changes", () => {
  it("Save draft and Bulk pricing save up to 500 prices in one call, with one activity entry each", async () => {
    const ids = addProducts(300);
    const d = await newDealer("Apex");
    await admin("catalog.assign", { dealerId: d.id, variantIds: ids.slice(0, 200) });
    await admin("catalog.assign", { dealerId: d.id, variantIds: ids.slice(200) });
    calls.clear();
    const res = await admin("prices.saveDrafts", { dealerId: d.id, items: ids.map((variantId, i) => ({ variantId, pricePaise: 10000 + i, taxBasis: "exclusive", startsAt: null, endsAt: null })) });
    expect(res.drafted).toBe(300);
    expect(count("saveDraftBatch")).toBe(1);
    expect(count("insertRule")).toBe(0);
    expect(count("appendAuditBatch")).toBe(1);
    const saved = repo.state.audit.filter((a) => a.event_type === "price.draft_saved");
    expect(saved).toHaveLength(300);
    expect(saved.every((a) => a.entity_id)).toBe(true);
  });

  it("Bulk adjust and Copy from another dealer also save in one call", async () => {
    const ids = addProducts(120);
    const a = await newDealer("Alpha");
    await admin("prices.importCommit", { dealerId: a.id, csv: sheet(ids), skipInvalid: false });
    await admin("prices.publish", { dealerId: a.id });

    calls.clear();
    await admin("prices.bulkAdjust", { dealerId: a.id, variantIds: ids.slice(0, 120), percent: 10, confirm: true });
    expect(count("saveDraftBatch")).toBe(1);
    expect(count("insertRule")).toBe(0);

    const b = await newDealer("Beta");
    calls.clear();
    const res = await admin("prices.copyFrom", { dealerId: b.id, fromDealerId: a.id, withPrices: true });
    expect(res).toMatchObject({ assigned: 120, drafted: 120 });
    expect(count("saveDraftBatch")).toBe(1);
    expect(count("insertRule")).toBe(0);
  });
});

describe("edits made in the preview", () => {
  const priceOf = async (dealerId: string, variantId: number) => (await repo.listRules(dealerId, { statuses: ["draft"] })).find((r) => r.odoo_variant_id === variantId)?.unit_price_paise;

  it("changes the price that the preview shows and the import saves", async () => {
    const ids = addProducts(5);
    const d = await newDealer("Edited");
    const edits = [{ line: 3, price: "999.50", tax: "inclusive", from: "", until: "", moq: "6" }];
    const preview = await admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids), edits });
    const row = preview.rows.find((r: any) => r.line === 3);
    expect(row).toMatchObject({ newPricePaise: 99950, taxBasis: "inclusive", minQty: 6, edited: true, status: "ok" });
    expect(preview.rows.filter((r: any) => r.edited)).toHaveLength(1);

    await admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids), skipInvalid: false, edits });
    expect(await priceOf(d.id, ids[1])).toBe(99950);
    expect(await priceOf(d.id, ids[0])).toBe(10000);
  });

  it("checks an edit like a file cell: a bad price is an error naming the line, and nothing is saved", async () => {
    const ids = addProducts(3);
    const d = await newDealer("BadEdit");
    const edits = [{ line: 2, price: "abc" }];
    const preview = await admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids), edits });
    expect(preview.rows[0]).toMatchObject({ status: "error", edited: true });
    await expect(admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids), skipInvalid: false, edits })).rejects.toBeInstanceOf(DealerError);
    expect(await repo.listRules(d.id, { statuses: ["draft"] })).toEqual([]);
  });

  it("ignores an edit for a line the file does not have", async () => {
    const ids = addProducts(2);
    const d = await newDealer("Ghost");
    const res = await admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids), edits: [{ line: 50, price: "1.00" }] });
    expect(res.rows).toHaveLength(2);
    expect(res.rows.some((r: any) => r.edited)).toBe(false);
  });

  it("rejects edits that are not a list of text values", async () => {
    const ids = addProducts(1);
    const d = await newDealer("Junk");
    await expect(admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids), edits: "x" })).rejects.toBeInstanceOf(DealerError);
    await expect(admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids), edits: [{ line: 2, price: 5 }] })).rejects.toBeInstanceOf(DealerError);
    await expect(admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids), edits: [{ line: 1, price: "5" }] })).rejects.toBeInstanceOf(DealerError);
  });
});

describe("preview columns", () => {
  it("sends the product's SKU and public reference price on every row", async () => {
    const ids = addProducts(2);
    const d = await newDealer("Columns");
    const preview = await admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids) });
    expect(preview.rows[0]).toMatchObject({ productSku: "BULK-0", publicPricePaise: 50000 });
    expect(preview.rows[1]).toMatchObject({ productSku: "BULK-1", publicPricePaise: 50000 });
  });
});

describe("edits that set Visible", () => {
  it("hides the product in the preview and on import, checked like a file cell", async () => {
    const ids = addProducts(3);
    const d = await newDealer("Hidden");
    const edits = [{ line: 2, price: "100.00", tax: "exclusive", from: "", until: "", moq: "6", visible: "no" }, { line: 3, price: "101.00", tax: "exclusive", from: "", until: "", moq: "", visible: "maybe" }];
    const preview = await admin("prices.importPreview", { dealerId: d.id, csv: sheet(ids), edits });
    expect(preview.rows[0]).toMatchObject({ visible: false, minQty: 6, status: "ok" });
    expect(preview.rows[1]).toMatchObject({ status: "error" });
    const good = [edits[0]];
    await admin("prices.importCommit", { dealerId: d.id, csv: sheet(ids), skipInvalid: false, edits: good });
    const access = await repo.listAccess(d.id);
    expect(access.find((a) => a.odoo_variant_id === ids[0])).toMatchObject({ is_visible: false, minimum_quantity: 6 });
    expect(access.find((a) => a.odoo_variant_id === ids[1])?.is_visible).toBe(true);
  });
});
