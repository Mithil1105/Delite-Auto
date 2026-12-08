// Dealer support requests: raised by a dealer, answered by Delite, never visible to another dealer.

import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor, type DealerSession } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "./memory.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };
const SUPPORT: AdminActor = { id: "22222222-2222-4222-8222-222222222222", role: "support" };

let auth: FakeAuth;
let notifier: RecordingNotifier;
let engine: ReturnType<typeof createDealerEngine>;
const admin = <T = any>(action: string, payload: Record<string, unknown> = {}, actor = OWNER) => engine.callAdmin(actor, action, payload) as Promise<T>;
const dealer = <T = any>(s: DealerSession, action: string, payload: Record<string, unknown> = {}) => engine.callDealer(s, action, payload) as Promise<T>;
const expectCode = async (p: Promise<unknown>, code: string) => {
  const err = await p.then(() => null, (e) => e);
  expect(err, `expected ${code}`).toBeInstanceOf(DealerError);
  expect((err as DealerError).code).toBe(code);
};
const request = (over: Record<string, unknown> = {}) => ({ category: "delivery", priority: "normal", subject: "Boxes arrived late", description: "Two boxes of seat covers arrived four days late.", ...over });

beforeEach(() => {
  auth = new FakeAuth();
  notifier = new RecordingNotifier();
  engine = createDealerEngine({ repo: new MemoryRepo(), odoo: new FakeOdoo(), auth, notifier });
});

async function session(email: string) {
  const { dealer: d } = await admin("dealers.create", { displayName: email, legalName: email, contactEmail: email });
  await admin("catalog.assign", { dealerId: d.id, variantIds: [1011] });
  await admin("prices.saveDraft", { dealerId: d.id, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" });
  await admin("prices.publish", { dealerId: d.id });
  await admin("dealers.invite", { id: d.id });
  return engine.resolveSession(auth.users.get(email)!);
}

describe("dealer support requests", () => {
  it("is raised by the dealer, sorted by urgency for Delite, and the reply comes back", async () => {
    const apex = await session("owner@apex.test");
    const first = await dealer(apex, "support.create", request());
    await dealer(apex, "support.create", request({ priority: "urgent", subject: "Order is blocked", orderNumber: "DLR-001001" }));
    expect(first.request).toMatchObject({ number: "SUP-00001", status: "open", contact: "owner@apex.test" });
    expect(notifier.support).toHaveLength(2);

    const inbox = await admin("support.list", { status: "unresolved" }, SUPPORT);
    expect(inbox.rows.map((r: any) => r.subject)).toEqual(["Order is blocked", "Boxes arrived late"]);
    expect((await admin("support.openCount")).count).toBe(2);

    await admin("support.update", { id: first.request.id, status: "resolved", reply: "Credit note sent." }, SUPPORT);
    const mine = await dealer(apex, "support.list");
    expect(mine.requests.find((r: any) => r.id === first.request.id)).toMatchObject({ status: "resolved", reply: "Credit note sent." });
    expect((await admin("support.openCount")).count).toBe(1);
    expect(notifier.support.at(-1)).toMatchObject({ event: "answered" });
  });

  it("never shows one dealer another dealer's requests and rejects incomplete ones", async () => {
    const apex = await session("owner@apex.test");
    const bolt = await session("owner@bolt.test");
    await dealer(apex, "support.create", request());
    expect((await dealer(bolt, "support.list", { dealerId: apex.dealer.id })).requests).toEqual([]);
    await expectCode(dealer(apex, "support.create", request({ priority: "now!" })), "VALIDATION");
    await expectCode(dealer(apex, "support.create", request({ category: "x" })), "VALIDATION");
    await expectCode(dealer(apex, "support.create", request({ description: "too short" })), "VALIDATION");
    await expectCode(admin("support.update", { id: "33333333-3333-4333-8333-333333333333", status: "resolved" }), "NOT_FOUND");
  });
});
