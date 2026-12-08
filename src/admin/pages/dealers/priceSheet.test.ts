// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor } from "../../../../supabase/functions/_shared/dealer/engine";
import { parseCsv, parsePriceCsv } from "../../../../supabase/functions/_shared/dealer/csv";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "../../../../supabase/functions/_shared/dealer/memory";
import type { GridRow } from "./adminDealerApi";
import { buildPriceSheet, readPriceSheet } from "./priceSheet";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };
let engine: ReturnType<typeof createDealerEngine>;
const admin = <T = any>(action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<T>;

beforeEach(() => {
  const clock = new Date("2026-12-08T10:00:00.000Z");
  engine = createDealerEngine({ repo: new MemoryRepo(undefined, () => clock), odoo: new FakeOdoo(), auth: new FakeAuth(), notifier: new RecordingNotifier(), now: () => clock });
});

/** A dealer with one published price (with an end date) and one product still unpriced, and their template. */
async function dealerWithTemplate() {
  const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: "a@apex.test" });
  await admin("catalog.assign", { dealerId: dealer.id, variantIds: [1011, 1021] });
  await admin("prices.saveDraft", { dealerId: dealer.id, variantId: 1011, pricePaise: 199999, taxBasis: "inclusive", startsAt: "2026-12-07T18:30:00.000Z", endsAt: "2027-01-30T18:30:00.000Z" });
  await admin("prices.publish", { dealerId: dealer.id });
  const grid = async () => (await admin<{ rows: GridRow[] }>("catalog.get", { dealerId: dealer.id })).rows;
  const file = buildPriceSheet(await grid(), "2026-12-08");
  const csv = await readPriceSheet(file.buffer as ArrayBuffer);
  return { dealerId: dealer.id as string, grid, file, csv };
}

/** Changes cells in the CSV read from the template, by product number. */
function edit(csv: string, variantId: number, values: Record<string, string>) {
  const [header, ...rows] = parseCsv(csv);
  const next = rows.map((row) => (row[header.indexOf("id")] === String(variantId) ? header.map((h, i) => values[h] ?? row[i]) : row));
  return [header, ...next].map((r) => r.join(",")).join("\n");
}

describe("dealer price Excel template", () => {
  it("carries the grid's values, and importing it untouched changes nothing", async () => {
    const { dealerId, csv } = await dealerWithTemplate();
    expect(parseCsv(csv)[0]).toEqual(["id", "sku", "price", "tax", "start", "end", "moq"]);
    const priced = parsePriceCsv(csv).rows.find((r) => r.variantId === 1011)!;
    expect(priced).toMatchObject({ priceRupees: 1999.99, taxBasis: "inclusive", minQty: 1, visible: null, errors: [] });
    expect(priced.endsAt).toBe("2027-01-30T18:30:00.000Z");
    const preview = await admin("prices.importPreview", { dealerId, csv });
    expect(preview.rows.map((r: any) => [r.status, r.action])).toEqual([["ok", "unchanged"], ["ok", "unchanged"]]);
    expect(await admin("prices.importCommit", { dealerId, csv })).toEqual({ drafted: 0, assigned: 0, skipped: 0 });
  });

  it("applies an edited price as a draft, and MOQ straight away", async () => {
    const { dealerId, grid, csv } = await dealerWithTemplate();
    const changed = edit(edit(csv, 1011, { moq: "12" }), 1021, { price: "6200", tax: "excl. tax", start: "15-12-2026", end: "2027-01-15" });
    const preview = await admin("prices.importPreview", { dealerId, csv: changed });
    const by = (id: number) => preview.rows.find((r: any) => r.variantId === id);
    expect(by(1011).changes).toEqual(["MOQ"]);
    expect(by(1021)).toMatchObject({ action: "create", changes: ["price"], newPricePaise: 620000 });
    expect(await admin("prices.importCommit", { dealerId, csv: changed })).toEqual({ drafted: 1, assigned: 0, skipped: 0, updated: 1 });
    const rows = await grid();
    expect(rows.find((r) => r.variantId === 1011)).toMatchObject({ minQty: 12, isVisible: true, draftPrice: null });
    // Day first, and midnight in India — the same instant the grid's own date boxes save.
    expect(rows.find((r) => r.variantId === 1021)!.draftPrice).toMatchObject({ pricePaise: 620000, startsAt: "2026-12-14T18:30:00.000Z", endsAt: "2027-01-14T18:30:00.000Z" });
  });

  it("reports an unknown product number and a bad date", async () => {
    const { dealerId } = await dealerWithTemplate();
    const preview = await admin("prices.importPreview", { dealerId, csv: "id,price,start\n999999,100,\n1011,100,31-02-2027" });
    expect(preview.rows[0].errors.join()).toMatch(/#999999 was not found/);
    expect(preview.rows[1].errors.join()).toMatch(/not a valid date/);
  });

  it("refuses a file that isn't a spreadsheet", async () => {
    await expect(readPriceSheet(new TextEncoder().encode("sku,price").buffer as ArrayBuffer)).rejects.toThrow(/Excel/);
  });
});
