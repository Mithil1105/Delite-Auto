// The activity log and admin order timeline say who, by name; dealers never get those names.

import { describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor } from "./engine.ts";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "./memory.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };

describe("activity names", () => {
  it("returns the admin's and dealer user's names and the product names", async () => {
    const repo = new MemoryRepo();
    repo.state.admins.push({ id: OWNER.id, fullName: "Jay Mistry", role: "owner" });
    const engine = createDealerEngine({ repo, odoo: new FakeOdoo(), auth: new FakeAuth(), notifier: new RecordingNotifier() });
    const admin = (action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<any>;

    const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: "owner@apex.test", contactName: "Ravi Shah" });
    await admin("catalog.assign", { dealerId: dealer.id, variantIds: [1011] });
    await admin("prices.saveDraft", { dealerId: dealer.id, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" });
    await admin("prices.publish", { dealerId: dealer.id });
    await admin("dealers.invite", { id: dealer.id });
    const owner = repo.state.users[0];
    await engine.resolveSession(owner.auth_user_id);

    const res = await admin("audit.list", { dealerId: dealer.id });
    expect(res.rows.find((r: any) => r.event === "dealer.created").actorName).toBe("Jay Mistry");
    expect(res.rows.find((r: any) => r.event === "dealer.activated").actorName).toBe("Ravi Shah");
    expect(res.lookups.products["1011"]).toBeTruthy();
    // Pictures are filed under the product id, and "Add name" needs the login behind each account.
    expect(res.lookups.templates["1011"]).toBeGreaterThan(0);
    expect(res.lookups.accounts[owner.auth_user_id]).toEqual({ userId: owner.id, login: "owner@apex.test", named: false });
  });
});

describe("dealer user names", () => {
  it("shows the saved name, else the contact person's, and lets a user set only their own", async () => {
    const repo = new MemoryRepo();
    const engine = createDealerEngine({ repo, odoo: new FakeOdoo(), auth: new FakeAuth(), notifier: new RecordingNotifier() });
    const admin = (action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<any>;
    const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: "owner@apex.test", contactName: "Ravi Shah", contactPhone: "98765 43210" });
    await admin("catalog.assign", { dealerId: dealer.id, variantIds: [1011] });
    await admin("prices.saveDraft", { dealerId: dealer.id, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" });
    await admin("prices.publish", { dealerId: dealer.id });
    await admin("dealers.invite", { id: dealer.id });
    await admin("dealers.addUser", { id: dealer.id, name: " Meera Patel ", phone: "91234 56780" });
    await admin("dealers.addUser", { id: dealer.id, phone: "90000 11111" });

    const names = async () => (await admin("dealers.get", { id: dealer.id })).users.map((u: any) => u.name);
    expect(await names()).toEqual(["Ravi Shah", "Meera Patel", null]);

    const unnamed = repo.state.users[2];
    const session = await engine.resolveSession(unnamed.auth_user_id);
    expect(((await engine.callDealer(session, "me.essential", {})) as any).user.name).toBeNull();
    await engine.callDealer(session, "account.setName", { name: "Kiran Desai" });
    expect(await names()).toEqual(["Ravi Shah", "Meera Patel", "Kiran Desai"]);
    await expect(engine.callDealer(session, "account.setName", { name: "K" })).rejects.toThrow();
  });
});

describe("first sign-in", () => {
  it("is recorded once even when the portal's first requests arrive together", async () => {
    const repo = new MemoryRepo();
    const engine = createDealerEngine({ repo, odoo: new FakeOdoo(), auth: new FakeAuth(), notifier: new RecordingNotifier() });
    const admin = (action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<any>;
    const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: "owner@apex.test" });
    await admin("catalog.assign", { dealerId: dealer.id, variantIds: [1011] });
    await admin("prices.saveDraft", { dealerId: dealer.id, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" });
    await admin("prices.publish", { dealerId: dealer.id });
    await admin("dealers.invite", { id: dealer.id });
    const events = () => repo.state.audit.map((r) => r.event_type).filter((e) => e === "dealer.activated" || e === "team.user_activated");

    const first = repo.state.users[0].auth_user_id;
    const sessions = await Promise.all([engine.resolveSession(first), engine.resolveSession(first), engine.resolveSession(first)]);
    expect(events()).toEqual(["dealer.activated"]);
    expect(sessions.map((s) => [s.dealer.status, s.user.status])).toEqual(Array(3).fill(["active", "active"]));

    // A colleague joining later is their own first sign-in, not the dealer's.
    await admin("dealers.addUser", { id: dealer.id, name: "Meera Patel", phone: "91234 56780" });
    const second = repo.state.users[1].auth_user_id;
    await Promise.all([engine.resolveSession(second), engine.resolveSession(second)]);
    expect(events()).toEqual(["dealer.activated", "team.user_activated"]);
  });
});
