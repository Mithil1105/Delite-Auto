// Several users per dealer, each with an email, a mobile number, or both.

import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "./memory.ts";
import { mobileLoginEmail, normalizeMobile } from "./mobile.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };

let repo: MemoryRepo;
let auth: FakeAuth;
let notifier: RecordingNotifier;
let engine: ReturnType<typeof createDealerEngine>;
const admin = <T = any>(action: string, payload: Record<string, unknown> = {}) => engine.callAdmin(OWNER, action, payload) as Promise<T>;
const expectCode = async (p: Promise<unknown>, code: string) => {
  const err = await p.then(() => null, (e) => e);
  expect(err, `expected ${code}`).toBeInstanceOf(DealerError);
  expect((err as DealerError).code).toBe(code);
};

beforeEach(() => {
  repo = new MemoryRepo();
  auth = new FakeAuth();
  notifier = new RecordingNotifier();
  engine = createDealerEngine({ repo, odoo: new FakeOdoo(), auth, notifier });
});

async function invitedDealer(email = "owner@apex.test") {
  const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: email });
  await admin("catalog.assign", { dealerId: dealer.id, variantIds: [1011] });
  await admin("prices.saveDraft", { dealerId: dealer.id, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" });
  await admin("prices.publish", { dealerId: dealer.id });
  await admin("dealers.invite", { id: dealer.id });
  return dealer.id as string;
}

describe("mobile numbers", () => {
  it("accepts the usual ways of typing an Indian number and nothing else", () => {
    for (const ok of ["9876543210", "98765 43210", "098765-43210", "919876543210", "+91 98765 43210"]) expect(normalizeMobile(ok), ok).toBe("+919876543210");
    expect(normalizeMobile("+971 50 123 4567")).toBe("+971501234567");
    for (const bad of ["", "12345", "5876543210", "+91 12345 67890", "98765abc10"]) expect(normalizeMobile(bad), bad).toBeNull();
  });

  it("adds users by email, mobile or both; no password is ever created for anyone to see", async () => {
    const id = await invitedDealer();
    const byEmail = await admin("dealers.addUser", { id, email: "a@apex.test" });
    const both = await admin("dealers.addUser", { id, email: "b@apex.test", phone: "98765 43210" });
    const byPhone = await admin("dealers.addUser", { id, phone: "91234 56780" });
    for (const added of [byEmail, both, byPhone]) expect(Object.keys(added)).toEqual(["user"]);
    expect(byPhone.user).toMatchObject({ email: null, phone: "+919123456780" });

    const { users } = await admin("dealers.get", { id });
    expect(users.map((u: any) => [u.email, u.phone])).toEqual([["owner@apex.test", null], ["a@apex.test", null], ["b@apex.test", "+919876543210"], [null, "+919123456780"]]);
    expect(await engine.emailForMobile("+91 98765 43210")).toBe("b@apex.test");
    expect(await engine.emailForMobile("9123456780")).toBe(mobileLoginEmail("+919123456780"));
    expect(await engine.emailForMobile("9000000000")).toBeNull();
    expect(auth.invites.map((i) => i.email)).not.toContain(mobileLoginEmail("+919123456780"));
  });

  it("refuses a missing or invalid contact and a number already in use at any dealer", async () => {
    const id = await invitedDealer();
    await expectCode(admin("dealers.addUser", { id }), "VALIDATION");
    await expectCode(admin("dealers.addUser", { id, phone: "123" }), "VALIDATION");
    await expectCode(admin("dealers.addUser", { id, email: mobileLoginEmail("+919123456780") }), "VALIDATION");
    await admin("dealers.addUser", { id, phone: "9123456780" });
    const other = await invitedDealer("owner@bolt.test");
    await expectCode(admin("dealers.addUser", { id: other, email: "c@bolt.test", phone: "+919123456780" }), "CONFLICT");
  });

  it("a mobile-only user gets no reset email, and cannot sign in once disabled", async () => {
    const id = await invitedDealer();
    const { user } = await admin("dealers.addUser", { id, phone: "9123456780" });
    await expectCode(admin("dealers.sendReset", { id, userId: user.id }), "VALIDATION");
    expect(auth.resets).toEqual([]);
    await admin("dealers.setUserStatus", { id, userId: user.id, status: "disabled" });
    expect(await engine.emailForMobile("9123456780")).toBeNull();
  });

  it("prepares a WhatsApp draft for the admin to review and send", async () => {
    const id = await invitedDealer();
    const { user } = await admin("dealers.addUser", { id, phone: "9123456780" });
    const manual = await admin("dealers.whatsappDraft", { id, userId: user.id, purpose: "invite" });
    expect(manual.sent).toBe(false);
    expect(manual.message).toContain("reset-password?type=recovery&token_hash=");
    expect(notifier.whatsapp).toHaveLength(0);
    // The link itself is a secret: it must never reach the activity log.
    const audit = await admin("audit.list", { dealerId: id });
    expect(JSON.stringify(audit.rows)).not.toContain("token_hash");
  });

  it("never sends one login's link to the number another login signs in with", async () => {
    const id = await invitedDealer();
    await admin("dealers.update", { id, contactPhone: "9123456780", contactName: "Ravi" });
    const { user } = await admin("dealers.addUser", { id, phone: "9123456780" });
    const owner = (await admin("dealers.get", { id })).users.find((u: { id: string }) => u.id !== user.id);
    await expectCode(admin("dealers.whatsappDraft", { id, userId: owner.id, purpose: "invite" }), "CONFLICT");
    const draft = await admin("dealers.whatsappDraft", { id, userId: user.id, purpose: "invite" });
    expect(draft.message).toContain("Hello Ravi,");
  });

});
