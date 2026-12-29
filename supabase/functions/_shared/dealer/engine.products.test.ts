// Products a dealer offers to sell on Delite: only an owner/admin approval ever reaches Odoo.

import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor, type DealerSession } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, FakePhotos, MemoryRepo, RecordingNotifier } from "./memory.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };
const JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3));

let auth: FakeAuth;
let odoo: FakeOdoo;
let notifier: RecordingNotifier;
let clock: number;
let engine: ReturnType<typeof createDealerEngine>;
/* eslint-disable @typescript-eslint/no-explicit-any */
const admin = (action: string, payload: Record<string, unknown> = {}, actor = OWNER) => engine.callAdmin(actor, action, payload) as Promise<any>;
const dealer = (s: DealerSession, action: string, payload: Record<string, unknown> = {}) => engine.callDealer(s, action, payload) as Promise<any>;
const expectCode = async (p: Promise<unknown>, code: string) => {
  const err = await p.then(() => null, (e) => e);
  expect(err, `expected ${code}`).toBeInstanceOf(DealerError);
  expect((err as DealerError).code).toBe(code);
};

beforeEach(() => {
  auth = new FakeAuth();
  odoo = new FakeOdoo();
  notifier = new RecordingNotifier();
  clock = Date.parse("2026-12-26T09:00:00Z");
  const now = () => new Date((clock += 1000));
  engine = createDealerEngine({ repo: new MemoryRepo(undefined, now), odoo, auth, notifier, photos: new FakePhotos(), now });
});

async function session(email: string) {
  const { dealer: d } = await admin("dealers.create", { displayName: email, legalName: email, contactEmail: email });
  await admin("catalog.assign", { dealerId: d.id, variantIds: [1011] });
  await admin("prices.saveDraft", { dealerId: d.id, variantId: 1011, pricePaise: 400000, taxBasis: "exclusive" });
  await admin("prices.publish", { dealerId: d.id });
  await admin("dealers.invite", { id: d.id });
  return engine.resolveSession(auth.users.get(email)!);
}
async function product(s: DealerSession, over: Record<string, unknown> = {}) {
  const { path } = await dealer(s, "products.uploadPhoto", { data: JPEG });
  return { name: "Creta floor mats", description: "Five piece black floor mat set for Creta.", vehicle: "car", brandId: 25, typeId: 59, dealerPricePaise: 90000, gstRate: 18, quantity: 10, fits: "Creta 2024", photos: [path], ...over };
}
const approval = (r: any, over: Record<string, unknown> = {}) => ({ id: r.id, updatedAt: r.updatedAt, name: r.name, description: r.description, vehicle: r.vehicle, brandId: r.brandId, typeId: r.typeId, sellingPricePaise: 149900, publish: true, ...over });

describe("dealer product requests", () => {
  it("reaches Odoo only when approved, with the admin's price and the right categories", async () => {
    const apex = await session("owner@apex.test");
    const { request } = await dealer(apex, "products.save", await product(apex));
    expect(request).toMatchObject({ number: "PRD-00001", status: "pending", brandName: "4N", typeName: "CAR MATS" });
    expect(odoo.created).toHaveLength(0);
    expect((await admin("products.openCount")).count).toBe(1);

    await admin("products.approve", approval(request));
    expect(odoo.created).toHaveLength(1);
    expect(odoo.created[0]).toMatchObject({ name: "Creta floor mats", sellingPricePaise: 149900, vehicle: "car", categoryIds: [25, 59], publish: true, photos: [JPEG] });
    expect(odoo.created[0].description).toContain("Fits: Creta 2024");
    const mine = (await dealer(apex, "products.list")).requests[0];
    expect(request.liveSlug).toBeNull();
    expect(mine).toMatchObject({ status: "approved", published: true, liveSlug: "creta-floor-mats--901" });
    expect(mine).not.toHaveProperty("lastError");
    expect(notifier.products.map((x) => x.event)).toEqual(["submitted", "approved"]);
    // A second click never makes a second product, and an approved one can't be edited by the dealer.
    await expectCode(admin("products.approve", approval(request)), "CONFLICT");
    await expectCode(dealer(apex, "products.save", await product(apex, { id: request.id })), "CONFLICT");
    expect(odoo.created).toHaveLength(1);
  });

  it("keeps waiting when Odoo fails, and can be approved again", async () => {
    const apex = await session("owner@apex.test");
    const { request } = await dealer(apex, "products.save", await product(apex, { brandId: null, typeId: null }));
    odoo.down = true;
    await expectCode(admin("products.approve", approval(request)), "ODOO_UNAVAILABLE");
    const row = (await admin("products.list", { status: "pending" })).rows[0];
    expect(row.lastError).toMatch(/unreachable/);
    odoo.down = false;
    await admin("products.approve", approval(row, { publish: false }));
    expect((await admin("products.list", { status: "approved" })).rows[0]).toMatchObject({ published: false, odooTemplateId: 901 });
  });

  it("goes back to the dealer for changes, and an admin can't approve an old version", async () => {
    const apex = await session("owner@apex.test");
    const { request } = await dealer(apex, "products.save", await product(apex));
    await expectCode(admin("products.requestChanges", { id: request.id }), "VALIDATION");
    await admin("products.requestChanges", { id: request.id, note: "Add a clearer photo" });
    expect((await dealer(apex, "products.list")).requests[0]).toMatchObject({ status: "changes_needed", note: "Add a clearer photo" });
    const { request: again } = await dealer(apex, "products.save", await product(apex, { id: request.id, dealerPricePaise: 95000 }));
    expect(again).toMatchObject({ status: "pending", note: null, dealerPricePaise: 95000 });
    await expectCode(admin("products.approve", approval(request)), "CONFLICT");
    await admin("products.reject", { id: request.id, note: "Not for us" });
    expect(odoo.created).toHaveLength(0);
  });

  it("keeps dealers apart, checks the input and is closed to other admin roles", async () => {
    const apex = await session("owner@apex.test");
    const bolt = await session("owner@bolt.test");
    const input = await product(apex);
    const { request } = await dealer(apex, "products.save", input);
    expect((await dealer(bolt, "products.list")).requests).toEqual([]);
    await expectCode(dealer(bolt, "products.save", await product(bolt, { id: request.id })), "NOT_FOUND");
    await expectCode(dealer(bolt, "products.save", input), "VALIDATION"); // another dealer's photo
    for (const bad of [{ photos: [] }, { gstRate: 7 }, { vehicle: "boat" }, { brandId: 11 }, { hsnCode: "12" }, { dealerPricePaise: 0 }, { quantity: 1.5 }, { name: "x" }]) await expectCode(dealer(apex, "products.save", { ...input, ...bad }), "VALIDATION");
    await expectCode(dealer(apex, "products.uploadPhoto", { data: btoa("<svg onload=1>") }), "VALIDATION");
    for (const role of ["support", "content"]) await expectCode(admin("products.approve", approval(request), { id: OWNER.id, role }), "FORBIDDEN");
  });

  it("archives in Odoo instead of deleting, and can bring the product back", async () => {
    const apex = await session("owner@apex.test");
    const { request } = await dealer(apex, "products.save", await product(apex));
    await expectCode(admin("products.archive", { id: request.id, note: "x" }), "CONFLICT"); // not approved yet
    await admin("products.approve", approval(request));
    await expectCode(admin("products.archive", { id: request.id }), "VALIDATION"); // no reason
    odoo.openOrders = 2;
    expect(await admin("products.openOrders", { id: request.id })).toEqual({ count: 2 });

    odoo.down = true;
    await expectCode(admin("products.archive", { id: request.id, note: "Out of season" }), "ODOO_UNAVAILABLE");
    expect(await admin("products.openOrders", { id: request.id })).toEqual({ count: null });
    odoo.down = false;
    expect((await admin("products.list", { status: "approved" })).rows[0]).toMatchObject({ published: true, odooState: "live" });

    await admin("products.archive", { id: request.id, note: "Out of season" });
    expect(odoo.states.get(901)).toEqual({ active: false, published: false });
    expect((await dealer(apex, "products.list")).requests[0]).toMatchObject({ status: "archived", published: false, note: "Out of season" });
    await expectCode(admin("products.archive", { id: request.id, note: "x" }), "CONFLICT");

    await admin("products.unarchive", { id: request.id });
    expect(odoo.states.get(901)).toEqual({ active: true, published: false });
    expect((await dealer(apex, "products.list")).requests[0]).toMatchObject({ status: "approved", published: false, note: null });
    await expectCode(admin("products.unarchive", { id: request.id, publish: true }), "CONFLICT"); // not archived any more
    await admin("products.archive", { id: request.id, note: "Again" });
    await admin("products.unarchive", { id: request.id, publish: true });
    expect(odoo.states.get(901)).toEqual({ active: true, published: true });
    expect(odoo.created).toHaveLength(1);
    for (const action of ["products.archive", "products.unarchive", "products.keep"]) await expectCode(admin(action, { id: request.id, note: "x" }, { id: OWNER.id, role: "support" }), "FORBIDDEN");
  });

  it("keeps an approved product live until Delite answers the dealer's request to remove it", async () => {
    const apex = await session("owner@apex.test");
    const bolt = await session("owner@bolt.test");
    const { request } = await dealer(apex, "products.save", await product(apex));
    await expectCode(dealer(apex, "products.askRemoval", { id: request.id, reason: "x" }), "CONFLICT");
    await admin("products.approve", approval(request));
    await expectCode(dealer(apex, "products.delete", { id: request.id }), "CONFLICT");
    await expectCode(dealer(bolt, "products.askRemoval", { id: request.id, reason: "x" }), "NOT_FOUND");
    await expectCode(dealer(apex, "products.askRemoval", { id: request.id }), "VALIDATION");

    await dealer(apex, "products.askRemoval", { id: request.id, reason: "No more stock" });
    await expectCode(dealer(apex, "products.askRemoval", { id: request.id, reason: "again" }), "CONFLICT");
    expect(odoo.states.get(901)).toEqual({ active: true, published: true });
    expect(await admin("products.openCount")).toEqual({ count: 1, removals: 1 });
    expect((await admin("products.list", { askedRemoval: true })).rows[0]).toMatchObject({ status: "approved", removalReason: "No more stock" });

    await admin("products.keep", { id: request.id, note: "Two orders are open" });
    expect((await dealer(apex, "products.list")).requests[0]).toMatchObject({ status: "approved", removalReason: null, note: "Two orders are open", published: true });
    await dealer(apex, "products.askRemoval", { id: request.id, reason: "Please" });
    await dealer(apex, "products.cancelRemoval", { id: request.id });
    await expectCode(dealer(apex, "products.cancelRemoval", { id: request.id }), "CONFLICT");
    await dealer(apex, "products.askRemoval", { id: request.id, reason: "Really" });
    await admin("products.archive", { id: request.id }); // the dealer's own reason is enough
    expect((await admin("products.openCount")).count).toBe(0);
    expect(notifier.products.map((x) => x.event)).toEqual(["submitted", "approved", "removal asked", "kept on Delite", "removal asked", "removal asked", "removed from Delite"]);
  });

  it("lets a dealer delete only their own product, and only before approval", async () => {
    const apex = await session("owner@apex.test");
    const bolt = await session("owner@bolt.test");
    const { request } = await dealer(apex, "products.save", await product(apex));
    await expectCode(dealer(bolt, "products.delete", { id: request.id }), "NOT_FOUND");
    await dealer(apex, "products.delete", { id: request.id });
    expect((await dealer(apex, "products.list")).requests).toEqual([]);
    await expectCode(admin("products.approve", approval(request)), "NOT_FOUND");
    expect(odoo.created).toHaveLength(0);
  });

  it("notices what someone did in Odoo itself", async () => {
    const apex = await session("owner@apex.test");
    const { request } = await dealer(apex, "products.save", await product(apex));
    await admin("products.approve", approval(request));
    odoo.states.set(901, { active: false, published: true });
    expect((await dealer(apex, "products.list")).requests[0]).toMatchObject({ odooState: "archived", published: false });
    await admin("products.unarchive", { id: request.id, publish: true });
    expect((await admin("products.list")).rows[0]).toMatchObject({ odooState: "live", published: true });
    odoo.states.delete(901);
    expect((await admin("products.list")).rows[0]).toMatchObject({ odooState: "deleted", published: false });
    await expectCode(admin("products.unarchive", { id: request.id }), "CONFLICT");
    await admin("products.archive", { id: request.id, note: "Deleted in Odoo" });
    expect(odoo.states.has(901)).toBe(false);
  });

  it("keeps a history of every decision that can be filtered, also after the product is gone", async () => {
    const apex = await session("owner@apex.test");
    const bolt = await session("owner@bolt.test");
    const one = (await dealer(apex, "products.save", await product(apex))).request;
    const two = (await dealer(bolt, "products.save", await product(bolt, { name: "Seat cover 2024" }))).request;
    const three = (await dealer(bolt, "products.save", await product(bolt, { name: "Wrong product" }))).request;
    await admin("products.approve", approval(one, { name: "Creta floor mats, black" }));
    await admin("products.reject", { id: two.id, note: "Not for us" });
    await admin("products.archive", { id: one.id, note: "Out of season" });
    await dealer(bolt, "products.delete", { id: three.id });
    const history = async (p: Record<string, unknown> = {}) => (await admin("products.history", p)).rows.map((r: any) => r.event.replace("product.", ""));

    expect(await history()).toEqual(["archived", "rejected", "approved"]); // decisions only, newest first
    expect(await history({ show: "product.approved" })).toEqual(["approved"]);
    expect(await history({ show: "dealer" })).toEqual(["deleted", "submitted", "submitted", "submitted"]);
    expect(await history({ dealerId: bolt.dealer.id })).toEqual(["rejected"]);
    expect(await history({ requestId: one.id, show: "all" })).toEqual(["archived", "approved", "submitted"]);
    expect(await history({ search: "seat COVER" })).toEqual(["rejected"]);
    for (const search of ["PRD-00001", "prd 1", "1"]) expect(await history({ search })).toContain("approved");
    expect(await history({ search: "PRD-00001" })).toEqual(["archived", "approved"]);

    const [, , approved] = (await admin("products.history")).rows;
    expect(approved).toMatchObject({ actorType: "admin", dealerName: "owner@apex.test", newValue: { number: "PRD-00001", nameWas: "Creta floor mats", sellingPricePaise: 149900, dealerPricePaise: 90000 }, product: { status: "archived" } });
    expect((await admin("products.history", { show: "product.deleted" })).rows[0]).toMatchObject({ product: null, newValue: { name: "Wrong product" } });
    expect(await history({ to: approved.at })).toEqual(["approved"]);
    expect(await history({ from: approved.at })).toHaveLength(3);
    expect(await admin("products.history", { page: 2, pageSize: 2 })).toMatchObject({ total: 3, rows: [{ event: "product.approved" }] });
    // One line per product: its newest, and how many changes it had. Filters pick the newest one that matches.
    const all = await admin("products.history", { show: "all", pageSize: 100 });
    const each = await admin("products.history", { show: "all", pageSize: 100, perProduct: true });
    const productIds = [...new Set(all.rows.map((r: any) => r.entityId))];
    expect(each.rows.map((r: any) => r.entityId)).toEqual(productIds);
    expect(each.total).toBe(productIds.length);
    expect(each.rows.reduce((sum: number, r: any) => sum + r.changes, 0)).toBe(all.total);
    for (const r of each.rows) expect(r.id).toBe(all.rows.find((x: any) => x.entityId === r.entityId).id);
    expect((await admin("products.history", { show: "all", perProduct: true, page: 2, pageSize: 1 })).rows.map((r: any) => r.entityId)).toEqual([productIds[1]]);
    expect((await admin("products.history", { show: "product.approved", perProduct: true })).rows).toMatchObject([{ event: "product.approved", changes: 1 }]);
    await expectCode(admin("products.history", { show: "dealer.created" }), "VALIDATION");
    await expectCode(admin("products.history", { from: "soon" }), "VALIDATION");
    await expectCode(admin("products.history", {}, { id: OWNER.id, role: "support" }), "FORBIDDEN");
  });

  it("logs what Odoo refused, and narrows everything to one dealer", async () => {
    const apex = await session("owner@apex.test");
    const bolt = await session("owner@bolt.test");
    const one = (await dealer(apex, "products.save", await product(apex))).request;
    await dealer(bolt, "products.save", await product(bolt));
    odoo.down = true;
    // The categories are checked first, so leave them out to reach the creation itself.
    await expectCode(admin("products.approve", approval(one, { brandId: null, typeId: null })), "ODOO_UNAVAILABLE");
    odoo.down = false;
    const waiting = (await admin("products.list", { dealerId: apex.dealer.id })).rows[0];
    await admin("products.approve", approval(waiting));
    odoo.down = true;
    await expectCode(admin("products.archive", { id: one.id, note: "x" }), "ODOO_UNAVAILABLE");
    odoo.down = false;

    const log = (await admin("products.history", { show: "admin", dealerId: apex.dealer.id })).rows;
    expect(log.map((r: any) => [r.event, r.newValue.tried])).toEqual([["product.odoo_refused", "archive"], ["product.approved", undefined], ["product.odoo_refused", "approve"]]);
    expect((await admin("products.history")).rows).toHaveLength(1); // a refusal is not a decision
    expect((await admin("products.list", { dealerId: bolt.dealer.id })).total).toBe(1);
    expect((await admin("products.openCount", { dealerId: apex.dealer.id })).count).toBe(0);
    expect((await admin("products.openCount", { dealerId: bolt.dealer.id })).count).toBe(1);
    // The dealer's Activity tab says nothing about products, in any filter.
    expect((await admin("audit.list", { dealerId: apex.dealer.id, category: "product" })).total).toBe(0);
    const activity = (await admin("audit.list", { dealerId: apex.dealer.id, pageSize: 200 })).rows;
    expect(activity.length).toBeGreaterThan(0);
    expect(activity.some((r: any) => r.entity === "product_request")).toBe(false);
  });

  it("hides and shows an approved product with one switch", async () => {
    const apex = await session("owner@apex.test");
    const { request } = await dealer(apex, "products.save", await product(apex));
    await expectCode(admin("products.setVisible", { id: request.id, visible: true }), "CONFLICT"); // not approved yet
    await admin("products.approve", approval(request));
    const emails = notifier.products.length;
    expect((await admin("products.setVisible", { id: request.id, visible: false })).request).toMatchObject({ published: false, odooState: "hidden", status: "approved" });
    expect(odoo.states.get(901)).toEqual({ active: true, published: false });
    expect((await dealer(apex, "products.list")).requests[0].liveSlug).toBeNull(); // no page to open while hidden
    await admin("products.setVisible", { id: request.id, visible: true });
    expect(odoo.states.get(901)).toEqual({ active: true, published: true });
    expect(notifier.products).toHaveLength(emails);

    odoo.down = true;
    await expectCode(admin("products.setVisible", { id: request.id, visible: false }), "ODOO_UNAVAILABLE");
    odoo.down = false;
    expect((await admin("products.list")).rows[0].published).toBe(true);
    expect((await admin("products.history", { show: "admin" })).rows.map((r: any) => r.event)).toEqual(["product.odoo_refused", "product.shown", "product.hidden", "product.approved"]);

    await expectCode(admin("products.setVisible", { id: request.id }), "VALIDATION");
    await expectCode(admin("products.setVisible", { id: request.id, visible: false }, { id: OWNER.id, role: "support" }), "FORBIDDEN");
    odoo.states.set(901, { active: false, published: false }); // archived in Odoo itself
    await expectCode(admin("products.setVisible", { id: request.id, visible: true }), "CONFLICT");
    expect(odoo.states.get(901)).toEqual({ active: false, published: false });
  });

  describe("recycle bin", () => {
    const DAY = 24 * 60 * 60 * 1000;
    const history = async () => (await admin("products.history", { perProduct: true })).rows.map((r: any) => r.event);
    const bin = () => admin("products.bin");

    it("moves a product out of the admin's history and back, and the dealer sees no difference", async () => {
      const apex = await session("owner@apex.test");
      const { request } = await dealer(apex, "products.save", await product(apex));
      await expectCode(admin("products.historyDelete", { id: request.id }), "NOT_FOUND"); // nothing decided yet
      await admin("products.approve", approval(request));
      const before = await dealer(apex, "products.list");
      await admin("products.historyDelete", { id: request.id });
      expect(await history()).toEqual([]);
      expect(await bin()).toMatchObject({ total: 1, days: 30, rows: [{ event: "product.approved", entityId: request.id, dealerName: "owner@apex.test", product: { status: "approved" } }] });
      expect(await dealer(apex, "products.list")).toEqual(before);
      expect((await admin("products.list", { status: "approved" })).total).toBe(1);
      await expectCode(admin("products.historyDelete", { id: request.id }), "CONFLICT");
      // Something new about that product shows again, and can be deleted as well.
      await admin("products.setVisible", { id: request.id, visible: false });
      expect(await history()).toEqual(["product.hidden"]);
      await admin("products.historyDelete", { id: request.id });
      expect((await bin()).total).toBe(1);
      await admin("products.historyRestore", { id: request.id });
      expect(await history()).toEqual(["product.hidden"]);
      expect((await admin("products.history", { perProduct: true })).rows[0].changes).toBe(2);
      expect((await bin()).total).toBe(0);
      await expectCode(admin("products.historyRestore", { id: request.id }), "CONFLICT");
    });

    it("empties by itself after the chosen days", async () => {
      const apex = await session("owner@apex.test");
      const one = (await dealer(apex, "products.save", await product(apex))).request;
      const two = (await dealer(apex, "products.save", await product(apex, { name: "Seat cover" }))).request;
      for (const r of [one, two]) await admin("products.approve", approval(r));
      await admin("products.historyDelete", { id: one.id });
      clock += 20 * DAY;
      await admin("products.historyDelete", { id: two.id });
      clock += 11 * DAY;
      expect((await bin()).rows.map((r: any) => r.entityId)).toEqual([two.id]); // 31 and 11 days
      await expectCode(admin("products.historyRestore", { id: one.id }), "CONFLICT");
      expect(await history()).toEqual([]);
      for (const days of [0, 366, 1.5]) await expectCode(admin("products.binDays", { days }), "VALIDATION");
      await admin("products.binDays", { days: 10 });
      expect(await bin()).toMatchObject({ total: 0, days: 10 });
      // A later decision comes back alone, also after a new delete and restore.
      await admin("products.setVisible", { id: one.id, visible: false });
      await admin("products.historyDelete", { id: one.id });
      await admin("products.historyRestore", { id: one.id });
      expect((await admin("products.history", { perProduct: true })).rows).toMatchObject([{ event: "product.hidden", changes: 1 }]);
      for (const action of ["products.bin", "products.historyDelete", "products.historyRestore", "products.binDays"]) await expectCode(admin(action, { id: one.id, days: 5 }, { id: OWNER.id, role: "support" }), "FORBIDDEN");
    });
  });

  describe("Products page", () => {
    const list = async (p: Record<string, unknown> = {}) => (await admin("website.products", { pageSize: 50, ...p })).rows;

    it("lists every product and hides, shows, archives and brings back one without a dealer", async () => {
      expect((await list()).map((p: any) => p.templateId)).toEqual([101, 102, 103, 104, 105, 106, 107, 108, 109]);
      expect((await list({ state: "hidden" })).map((p: any) => p.templateId)).toEqual([109]);
      expect(await list({ search: "baleno mats" })).toMatchObject([{ templateId: 101, state: "live", pricePaise: 500000, slug: "maruti-baleno-floor-mats--101", dealerName: null }]);
      await expectCode(admin("website.products", { state: "sold" }), "VALIDATION");
      expect((await admin("website.allProducts")).rows.map((p: any) => p.templateId)).toEqual([101, 102, 103, 104, 105, 106, 107, 108, 109]);

      await admin("website.setVisible", { templateId: 101, visible: false });
      expect(odoo.states.get(101)).toEqual({ active: true, published: false });
      await admin("website.setVisible", { templateId: 101, visible: true });
      odoo.openOrders = 2;
      expect(await admin("website.openOrders", { templateId: 101 })).toEqual({ count: 2 });
      await admin("website.archive", { templateId: 101 });
      expect(odoo.states.get(101)).toEqual({ active: false, published: false });
      expect((await list({ state: "archived" })).map((p: any) => p.templateId)).toEqual([101]);
      expect((await admin("website.allProducts")).rows).toHaveLength(9);
      await expectCode(admin("website.setVisible", { templateId: 101, visible: true }), "CONFLICT");
      await expectCode(admin("website.archive", { templateId: 101 }), "CONFLICT");
      expect(await admin("website.unarchive", { templateId: 101 })).toEqual({ state: "hidden" });
      expect((await admin("website.product", { templateId: 101 })).product).toMatchObject({ state: "hidden" });
      await expectCode(admin("website.product", { templateId: 9999 }), "NOT_FOUND");
      odoo.down = true;
      await expectCode(admin("website.archive", { templateId: 101 }), "ODOO_UNAVAILABLE");
    });

    it("keeps the dealer's side right for a dealer's product", async () => {
      const apex = await session("owner@apex.test");
      const { request } = await dealer(apex, "products.save", await product(apex));
      await admin("products.approve", approval(request));
      const mine = async () => (await dealer(apex, "products.list")).requests[0];
      expect((await admin("website.product", { templateId: 901 })).product).toMatchObject({ dealerName: "owner@apex.test", state: "live" });
      await admin("website.setVisible", { templateId: 901, visible: false });
      expect(await mine()).toMatchObject({ status: "approved", published: false });
      await expectCode(admin("website.archive", { templateId: 901 }), "VALIDATION"); // the dealer must be told why
      await admin("website.archive", { templateId: 901, note: "Out of season" });
      expect(await mine()).toMatchObject({ status: "archived", note: "Out of season" });
      await admin("website.unarchive", { templateId: 901 });
      expect(await mine()).toMatchObject({ status: "approved", published: false });
      // Deleted in Odoo itself: it still opens, and archiving closes our record.
      odoo.states.delete(901);
      expect((await admin("website.product", { templateId: 901 })).product).toMatchObject({ state: "deleted", name: "Creta floor mats" });
      await admin("website.archive", { templateId: 901, note: "Gone" });
      expect(await mine()).toMatchObject({ status: "archived" });
    });

    it("lets merchandising look, but not change or see the dealer", async () => {
      const merch = { id: OWNER.id, role: "merchandising" };
      const apex = await session("owner@apex.test");
      const { request } = await dealer(apex, "products.save", await product(apex));
      await admin("products.approve", approval(request));
      expect((await admin("website.products", { search: "creta floor" }, merch)).rows).toMatchObject([{ templateId: 901, dealerName: null }]);
      for (const action of ["website.setVisible", "website.archive", "website.unarchive", "website.openOrders", "products.bin", "dealers.list", "audit.list"]) await expectCode(admin(action, { templateId: 901, visible: true }, merch), "FORBIDDEN");
      for (const action of ["website.products", "website.allProducts"]) await expectCode(admin(action, {}, { id: OWNER.id, role: "support" }), "FORBIDDEN");
    });
  });
});
