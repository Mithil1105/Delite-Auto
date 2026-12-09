// "Activate & invite on WhatsApp": the owner's login is created without any email, and the one-time link
// goes out as a WhatsApp draft the admin sends.

import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, MemoryRepo, RecordingNotifier } from "./memory.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };

let repo: MemoryRepo;
let auth: FakeAuth;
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
  engine = createDealerEngine({ repo, odoo: new FakeOdoo(), auth, notifier: new RecordingNotifier() });
});

async function readyDealer(extra: Record<string, unknown> = { contactPhone: "98765 43210", contactName: "Asha" }, email = "owner@apex.test") {
  const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: email, ...extra });
  await admin("catalog.assign", { dealerId: dealer.id, variantIds: [1011] });
  await admin("prices.saveDraft", { dealerId: dealer.id, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" });
  await admin("prices.publish", { dealerId: dealer.id });
  return dealer.id as string;
}

describe("dealers.invite with channel whatsapp", () => {
  it("creates the owner's login without emailing anyone, then prepares the WhatsApp draft", async () => {
    const id = await readyDealer();
    const res = await admin("dealers.invite", { id, channel: "whatsapp" });
    expect(res.dealer.status).toBe("invited");
    expect(auth.invites).toEqual([]); // no email went out
    expect(auth.mobileLogins).toEqual(["owner@apex.test"]);

    const { users } = await admin("dealers.get", { id });
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ id: res.userId, email: "owner@apex.test", phone: "+919876543210", role: "owner", status: "invited" });

    const draft = await admin("dealers.whatsappDraft", { id, userId: res.userId, purpose: "invite" });
    expect(draft).toMatchObject({ sent: false, phone: "+919876543210", purpose: "invite" });
    expect(draft.message).toContain("Hello Asha");
    expect(draft.message).toContain("token_hash=");
  });

  it("is not available without a valid mobile number, and creates nothing", async () => {
    const id = await readyDealer({});
    await expectCode(admin("dealers.invite", { id, channel: "whatsapp" }), "VALIDATION");
    const { dealer, users } = await admin("dealers.get", { id });
    expect(dealer.status).toBe("draft");
    expect(users).toEqual([]);
  });

  it("still checks the dealer is ready (products and prices) first", async () => {
    const { dealer } = await admin("dealers.create", { displayName: "Apex", legalName: "Apex Pvt Ltd", contactEmail: "o@apex.test", contactPhone: "98765 43210" });
    await expectCode(admin("dealers.invite", { id: dealer.id, channel: "whatsapp" }), "NOT_READY");
    expect(auth.mobileLogins).toEqual([]);
  });

  it("can be repeated without making a second login, and an unknown channel means email", async () => {
    const id = await readyDealer();
    const first = await admin("dealers.invite", { id, channel: "whatsapp" });
    const second = await admin("dealers.invite", { id, channel: "whatsapp" });
    expect(second.userId).toBe(first.userId);
    expect(auth.mobileLogins).toHaveLength(1);
    const { users } = await admin("dealers.get", { id });
    expect(users).toHaveLength(1);

    const other = await readyDealer({ contactPhone: "91234 56780" }, "x@other.test");
    const viaEmail = await admin("dealers.invite", { id: other });
    expect(viaEmail.userId).toBeUndefined();
    expect(auth.invites.map((i) => i.email)).toEqual(["x@other.test"]);
  });

  it("refuses an email that already has an account, pointing to the email invite", async () => {
    const id = await readyDealer();
    auth.users.set("owner@apex.test", "00000000-0000-4000-8000-000000000001");
    const err = await admin("dealers.invite", { id, channel: "whatsapp" }).then(() => null, (e) => e);
    expect(err).toBeInstanceOf(DealerError);
    expect((err as DealerError).code).toBe("CONFLICT");
    expect((err as DealerError).message).toMatch(/email invite/i);
  });

  it("refuses a mobile number another dealer's user already signs in with", async () => {
    const first = await readyDealer();
    await admin("dealers.invite", { id: first, channel: "whatsapp" });
    const second = await readyDealer({ contactPhone: "98765 43210" }, "other@apex.test");
    await expectCode(admin("dealers.invite", { id: second, channel: "whatsapp" }), "CONFLICT");
  });
});
