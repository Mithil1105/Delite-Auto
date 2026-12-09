// "Edit selected" sets MOQ and/or visibility on many products with one read and one write.
import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "./memory.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };
let repo: MemoryRepo;
let odoo: FakeOdoo;
let engine: ReturnType<typeof createDealerEngine>;
let writes = 0;
const admin = <T = any>(action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<T>;

beforeEach(() => {
  writes = 0;
  const inner = new MemoryRepo(undefined, () => new Date("2026-12-09T10:00:00.000Z"));
  repo = new Proxy(inner, { get(t, p, r) { const v = Reflect.get(t, p, r); return typeof v === "function" ? (...a: unknown[]) => { if (p === "upsertAccess") writes++; return v.apply(t, a); } : v; } });
  odoo = new FakeOdoo();
  engine = createDealerEngine({ repo, odoo, auth: new FakeAuth(), notifier: new RecordingNotifier(), now: () => new Date("2026-12-09T10:00:00.000Z"), random: () => 0.5 });
});

async function setup(n: number) {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    odoo.products.push({ templateId: 30000 + i, name: `P${i}`, sku: `P-${i}`, category: "C", publicPrice: 500, published: true, variants: [{ variantId: 300000 + i, sku: `P-${i}`, attrs: [] }] });
    ids.push(300000 + i);
  }
  const d = (await admin("dealers.create", { displayName: "Bulk", legalName: "Bulk Ltd", contactEmail: "bulk@x.test" })).dealer as { id: string };
  await admin("prices.importCommit", { dealerId: d.id, csv: ["id,price", ...ids.map((id) => `${id},100`)].join("\n"), skipInvalid: false });
  writes = 0;
  return { d, ids };
}
const access = async (dealerId: string) => repo.listAccess(dealerId);

describe("catalog.updateAccessMany", () => {
  it("sets the MOQ on many products with a single write", async () => {
    const { d, ids } = await setup(120);
    const res = await admin("catalog.updateAccessMany", { dealerId: d.id, variantIds: ids, minQty: 12 });
    expect(res).toEqual({ updated: 120, unchanged: 0, notAssigned: 0 });
    expect((await access(d.id)).every((a) => a.minimum_quantity === 12)).toBe(true);
    expect(writes).toBe(1);
  });

  it("hides products and takes them out of open carts", async () => {
    const { d, ids } = await setup(3);
    (repo as any).state.cart.push({ dealer_id: d.id, odoo_variant_id: ids[0] }, { dealer_id: d.id, odoo_variant_id: ids[2] });
    await admin("catalog.updateAccessMany", { dealerId: d.id, variantIds: [ids[0], ids[1]], isVisible: false });
    const rows = await access(d.id);
    expect(rows.filter((a) => !a.is_visible).map((a) => a.odoo_variant_id).sort()).toEqual([ids[0], ids[1]]);
    expect((repo as any).state.cart.map((c: any) => c.odoo_variant_id)).toEqual([ids[2]]);
  });

  it("counts products that already match, and ids that are not assigned", async () => {
    const { d, ids } = await setup(2);
    await admin("catalog.updateAccessMany", { dealerId: d.id, variantIds: [ids[0]], minQty: 5 });
    const res = await admin("catalog.updateAccessMany", { dealerId: d.id, variantIds: [ids[0], ids[1], 999999], minQty: 5 });
    expect(res).toEqual({ updated: 1, unchanged: 1, notAssigned: 1 });
  });

  it("needs an MOQ or a visibility, and a sensible MOQ", async () => {
    const { d, ids } = await setup(1);
    await expect(admin("catalog.updateAccessMany", { dealerId: d.id, variantIds: ids })).rejects.toBeInstanceOf(DealerError);
    await expect(admin("catalog.updateAccessMany", { dealerId: d.id, variantIds: ids, minQty: 0 })).rejects.toBeInstanceOf(DealerError);
  });
});
