// "Preview as dealer": the admin sees the dealer portal's own screens, fed from the dealer's data. Reads only.

import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "./memory.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };
let engine: ReturnType<typeof createDealerEngine>;
const admin = <T = any>(action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<T>;
const read = <T = any>(dealerId: string, readAction: string, readPayload: Record<string, unknown> = {}) => admin<T>("preview.read", { dealerId, readAction, readPayload });

let dealerId: string;
beforeEach(async () => {
  engine = createDealerEngine({ repo: new MemoryRepo(), odoo: new FakeOdoo(), auth: new FakeAuth(), notifier: new RecordingNotifier() });
  const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: "owner@apex.test" });
  dealerId = dealer.id;
  await admin("catalog.assign", { dealerId, variantIds: [1011] });
  await admin("prices.saveDraft", { dealerId, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" }); // a DRAFT price, not published
});

describe("preview.read", () => {
  it("answers the portal's own reads for this dealer", async () => {
    const me = await read(dealerId, "me.essential");
    expect(me.dealer.displayName).toBe("Apex");
    const extra = await read(dealerId, "me.extra");
    expect(extra.stats.assignedProducts).toBe(1);
    expect((await read(dealerId, "orders.list")).rows).toEqual([]);
    expect(await read(dealerId, "support.list")).toEqual({ requests: [] });
    expect(await read(dealerId, "team.list")).toHaveProperty("users");
    expect(await read(dealerId, "account.get")).toHaveProperty("dealer");
  });

  it("shows unpublished draft prices in the catalogue, like the admin preview", async () => {
    const cat = await read(dealerId, "catalog.list", { page: 1, pageSize: 12 });
    expect(cat.items).toHaveLength(1);
    expect(cat.items[0].fromPricePaise).toBe(400000);
  });

  it("refuses anything that is not a portal read", async () => {
    for (const action of ["cart.setItem", "orders.place", "support.create", "account.update", "dealers.create"]) {
      const err = await read(dealerId, action).then(() => null, (e) => e);
      expect(err, action).toBeInstanceOf(DealerError);
      expect((err as DealerError).code).toBe("VALIDATION");
    }
  });
});
