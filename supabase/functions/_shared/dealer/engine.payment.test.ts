// A dealer pays for a confirmed order with Razorpay. Runs the real engine against in-memory fakes and a fake Razorpay.
// The rules under test: the amount is the order total and nothing the browser says; only a valid signature (or the
// Razorpay webhook) unlocks an order; however many times and in whatever order the browser and the webhook arrive,
// the order is unlocked once; extra money is flagged, never silently applied; the admin sees how much was paid and how.
// See Documentations MD/dealer-online-payment.md.

import { beforeEach, describe, expect, it } from "vitest";
import { createDealerEngine, type AdminActor, type DealerSession } from "./engine.ts";
import { DealerError } from "./errors.ts";
import { FakeAuth, FakeOdoo, FakePayments, MemoryRepo, RecordingNotifier, RecordingRealtime } from "./memory.ts";
import { routeDealerPaymentEvent } from "./paymentWebhook.ts";

const OWNER: AdminActor = { id: "11111111-1111-4111-8111-111111111111", role: "owner" };
const SUPPORT: AdminActor = { id: "22222222-2222-4222-8222-222222222222", role: "support" };
const ADDRESS = { name: "Ravi Shah", phone: "9876543210", line1: "12 MG Road", city: "Ahmedabad", state: "Gujarat", pincode: "380001" };

let clock: Date;
let repo: MemoryRepo;
let auth: FakeAuth;
let payments: FakePayments;
let realtime: RecordingRealtime;
let engine: ReturnType<typeof createDealerEngine>;

const admin = <T = any>(action: string, payload: Record<string, unknown> = {}, actor: AdminActor = OWNER) => engine.callAdmin(actor, action, payload) as Promise<T>;
const call = <T = any>(s: DealerSession, action: string, payload: Record<string, unknown> = {}) => engine.callDealer(s, action, payload) as Promise<T>;
const expectCode = async (p: Promise<unknown>, code: string) => {
  const err = await p.then(() => null, (e) => e);
  expect(err, `expected ${code}`).toBeInstanceOf(DealerError);
  expect((err as DealerError).code).toBe(code);
  return err as DealerError;
};

beforeEach(() => {
  clock = new Date("2026-12-30T10:00:00.000Z");
  repo = new MemoryRepo(undefined, () => clock);
  auth = new FakeAuth();
  payments = new FakePayments();
  realtime = new RecordingRealtime();
  let seed = 0.12;
  engine = createDealerEngine({ repo, odoo: new FakeOdoo(), auth, notifier: new RecordingNotifier(), realtime, payments, now: () => clock, random: () => (seed = (seed * 7.3) % 1) });
});

async function dealerWithOrder(email: string, key: string, quantity = 1) {
  const { dealer } = await admin("dealers.create", { displayName: `Dealer ${email}`, legalName: `${email} Pvt Ltd`, contactEmail: email, contactPhone: "9988776655", gstin: "24ABCDE1234F1Z5" });
  await admin("catalog.assign", { dealerId: dealer.id, variantIds: [1011] });
  await admin("prices.saveDraft", { dealerId: dealer.id, variantId: 1011, pricePaise: 380000, taxBasis: "exclusive" });
  await admin("prices.publish", { dealerId: dealer.id });
  await admin("dealers.invite", { id: dealer.id });
  const s = await engine.resolveSession(auth.users.get(email)!);
  await call(s, "cart.setItem", { variantId: 1011, quantity });
  const { quote } = await call(s, "cart.get");
  const placed = await call(s, "orders.place", { idempotencyKey: key, acceptedFingerprint: quote.fingerprint, shippingAddress: ADDRESS });
  return { dealerId: dealer.id as string, s, orderId: placed.order.id as string, total: placed.order.totalPaise as number };
}
/** A confirmed order waiting for its payment. */
async function confirmedOrder(email = "owner@apex.test", key = "pay-key-0000000000001") {
  const o = await dealerWithOrder(email, key);
  await admin("orders.accept", { id: o.orderId });
  return o;
}
const start = (s: DealerSession, id: string) => call(s, "orders.payStart", { id });
const pay = (s: DealerSession, id: string, razorpayOrderId: string, razorpayPaymentId = "pay_TEST000001") => call(s, "orders.payConfirm", { id, razorpayOrderId, razorpayPaymentId, razorpaySignature: FakePayments.sign(razorpayOrderId, razorpayPaymentId) });
const captured = (razorpayOrderId: string, razorpayPaymentId: string, amount: number | null, method = "upi") => ({ event: "payment.captured", payload: { payment: { entity: { id: razorpayPaymentId, order_id: razorpayOrderId, ...(amount === null ? {} : { amount }), method } } } });
const events = async (orderId: string) => (await admin("orders.get", { id: orderId })).timeline.map((t: { event: string }) => t.event);

describe("starting a payment", () => {
  it("is refused until Delite has confirmed the order", async () => {
    const o = await dealerWithOrder("owner@apex.test", "pay-key-0000000000002");
    const err = await expectCode(start(o.s, o.orderId), "CONFLICT");
    expect(err.message).toMatch(/confirmed/i);
    expect(payments.orders).toEqual([]);
  });

  it("charges exactly the order total, whatever the browser says", async () => {
    const o = await confirmedOrder();
    const res = await call(o.s, "orders.payStart", { id: o.orderId, amountPaise: 100, amount: 1, total: 1 });
    expect(res).toMatchObject({ keyId: "rzp_test_fake", amountPaise: o.total, currency: "INR", razorpayOrderId: "order_FAKE001", description: expect.stringContaining("DLR-") });
    expect(payments.orders).toHaveLength(1);
    expect(payments.orders[0]).toMatchObject({ amountPaise: o.total, receipt: res.orderNumber, notes: expect.objectContaining({ dealer_order_id: o.orderId, dealer_order_number: res.orderNumber, dealer_id: o.dealerId }) });
    expect(JSON.stringify(res)).not.toMatch(/secret/i);
  });

  it("gives the dealer's own details to the payment window, and a click again reuses the same Razorpay order", async () => {
    const o = await confirmedOrder();
    const first = await start(o.s, o.orderId);
    expect(first.prefill).toMatchObject({ email: "owner@apex.test", contact: expect.any(String) });
    const second = await start(o.s, o.orderId);
    expect(second.razorpayOrderId).toBe(first.razorpayOrderId);
    expect(payments.orders).toHaveLength(1);
    expect(repo.state.onlinePayments).toHaveLength(1);
    expect(repo.state.onlinePayments[0]).toMatchObject({ status: "created", amount_paise: o.total, dealer_id: o.dealerId, dealer_order_id: o.orderId });
  });

  it("says so when payment is switched off or Razorpay is down, and keeps nothing behind", async () => {
    const o = await confirmedOrder();
    payments.isConfigured = false;
    await expectCode(start(o.s, o.orderId), "PAYMENT_UNAVAILABLE");
    payments.isConfigured = true;
    payments.createOrder = async () => {
      throw new Error("Razorpay order creation failed (500): boom");
    };
    const err = await expectCode(start(o.s, o.orderId), "PAYMENT_UNAVAILABLE");
    expect(err.message).not.toMatch(/boom|500/);
    expect(repo.state.onlinePayments).toEqual([]);
    const bare = createDealerEngine({ repo, odoo: new FakeOdoo(), auth, now: () => clock });
    await expectCode(bare.callDealer(o.s, "orders.payStart", { id: o.orderId }), "PAYMENT_UNAVAILABLE");
  });

  it("is refused for another dealer's order, a paid order and an order that has moved ahead", async () => {
    const a = await confirmedOrder("owner@apex.test", "pay-key-0000000000003");
    const b = await dealerWithOrder("owner@beta.test", "pay-key-0000000000004");
    await expectCode(start(b.s, a.orderId), "NOT_FOUND");
    await expectCode(call(b.s, "orders.payConfirm", { id: a.orderId, razorpayOrderId: "order_X", razorpayPaymentId: "pay_X", razorpaySignature: "x" }), "NOT_FOUND");
    expect(payments.orders).toEqual([]);

    await admin("orders.setPayment", { id: a.orderId, received: true });
    await expectCode(start(a.s, a.orderId), "CONFLICT"); // already paid
    await admin("orders.trackingUpdate", { id: a.orderId, milestone: "processing" });
    await expectCode(start(a.s, a.orderId), "CONFLICT");
  });
});

describe("confirming from the dealer's browser", () => {
  it("unlocks the order with a valid signature, and the dealer and the admin both see it paid with the amount", async () => {
    const o = await confirmedOrder();
    expect((await call(o.s, "orders.get", { id: o.orderId })).order.paymentLocked).toBe(true);
    const { razorpayOrderId } = await start(o.s, o.orderId);
    realtime.published = [];

    const res = await pay(o.s, o.orderId, razorpayOrderId);
    expect(res).toMatchObject({ paid: true, duplicate: false, order: { paymentLocked: false, payment: { method: "razorpay", amountPaise: o.total, reference: "pay_TEST000001" } } });

    const mine = await call(o.s, "orders.get", { id: o.orderId });
    expect(mine.order).toMatchObject({ paymentLocked: false, paymentReceivedAt: clock.toISOString(), payment: { method: "razorpay", amountPaise: o.total, reference: "pay_TEST000001", receivedAt: clock.toISOString() } });
    expect(mine.timeline.map((t: any) => t.event)).toContain("order.payment_received");
    expect(mine).not.toHaveProperty("onlinePayments"); // the dealer sees the result, not Razorpay's attempts

    const theirs = await admin("orders.get", { id: o.orderId });
    expect(theirs.order).toMatchObject({ paymentLocked: false, payment: { method: "razorpay", amountPaise: o.total, reference: "pay_TEST000001" } });
    expect(theirs.onlinePayments).toEqual([expect.objectContaining({ status: "paid", amountPaise: o.total, razorpayPaymentId: "pay_TEST000001", razorpayOrderId, paidVia: "browser" })]);
    const row = (await admin("orders.list", {})).rows.find((r: any) => r.id === o.orderId);
    expect(row.payment).toMatchObject({ method: "razorpay", amountPaise: o.total });

    expect(realtime.published).toEqual(expect.arrayContaining([
      { channel: `dealer-orders:${o.dealerId}`, event: "order_updated", payload: expect.objectContaining({ orderId: o.orderId, cause: "payment_received" }) },
      { channel: "admin-dealer-orders", event: "pending_count_changed", payload: {} },
    ]));
    // The admin can now set the stages, with no "mark as received" step.
    await admin("orders.trackingUpdate", { id: o.orderId, milestone: "processing" });
  });

  it("refuses a signature that isn't Razorpay's, keeps the order locked and records the attempt", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    const err = await expectCode(call(o.s, "orders.payConfirm", { id: o.orderId, razorpayOrderId, razorpayPaymentId: "pay_FORGED", razorpaySignature: "made-up" }), "VALIDATION");
    expect(err.message).toMatch(/confirm this payment/i);
    expect((await call(o.s, "orders.get", { id: o.orderId })).order).toMatchObject({ paymentLocked: true, payment: null });
    expect(repo.state.onlinePayments[0].status).toBe("created");
    expect(repo.state.audit.some((a) => a.event_type === "security.denied" && (a.new_value as any)?.reason === "bad_payment_signature")).toBe(true);
    // a real payment id signed for a different Razorpay order is just as useless
    await expectCode(call(o.s, "orders.payConfirm", { id: o.orderId, razorpayOrderId, razorpayPaymentId: "pay_B", razorpaySignature: FakePayments.sign("order_OTHER", "pay_B") }), "VALIDATION");
  });

  it("will not take a payment started for a different order", async () => {
    const o1 = await confirmedOrder("owner@apex.test", "pay-key-0000000000005");
    const { razorpayOrderId } = await start(o1.s, o1.orderId);
    // The same dealer's second order: confirming it must not accept the first order's payment.
    await call(o1.s, "cart.setItem", { variantId: 1011, quantity: 2 });
    const { quote } = await call(o1.s, "cart.get");
    const placed = await call(o1.s, "orders.place", { idempotencyKey: "pay-key-0000000000007", acceptedFingerprint: quote.fingerprint, shippingAddress: ADDRESS });
    const secondId = placed.order.id as string;
    await admin("orders.accept", { id: secondId });
    await expectCode(pay(o1.s, secondId, razorpayOrderId), "NOT_FOUND");
    expect((await call(o1.s, "orders.get", { id: secondId })).order.paymentLocked).toBe(true);
    expect((await call(o1.s, "orders.get", { id: o1.orderId })).order.paymentLocked).toBe(true);
  });

  it("applies a payment once, however often the browser repeats it", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    await pay(o.s, o.orderId, razorpayOrderId);
    const again = await pay(o.s, o.orderId, razorpayOrderId);
    expect(again).toMatchObject({ paid: true, duplicate: false });
    expect(repo.state.audit.filter((a) => a.event_type === "order.payment_received")).toHaveLength(1);
    await expectCode(start(o.s, o.orderId), "CONFLICT"); // paid: no second payment can be started
  });
});

describe("the Razorpay webhook", () => {
  it("unlocks the order by itself when the browser never reports back, and records how it was paid", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    const res = await routeDealerPaymentEvent(engine, captured(razorpayOrderId, "pay_WEB0001", o.total, "upi"));
    expect(res).toEqual({ handled: true, ok: true, note: null });
    const view = await admin("orders.get", { id: o.orderId });
    expect(view.order).toMatchObject({ paymentLocked: false, payment: { method: "razorpay", amountPaise: o.total, reference: "pay_WEB0001" } });
    expect(view.onlinePayments[0]).toMatchObject({ status: "paid", method: "upi", paidVia: "webhook" });
    expect(realtime.published.some((p) => p.channel === `dealer-orders:${o.dealerId}` && (p.payload as any).cause === "payment_received")).toBe(true);
    // the dealer's page, opened later, shows it paid
    expect((await call(o.s, "orders.get", { id: o.orderId })).order.payment).toMatchObject({ method: "razorpay", amountPaise: o.total });
  });

  it("does nothing twice when the browser and the webhook both report the payment, in either order", async () => {
    const first = await confirmedOrder("owner@apex.test", "pay-key-0000000000008");
    const a = await start(first.s, first.orderId);
    await pay(first.s, first.orderId, a.razorpayOrderId, "pay_AAA");
    await routeDealerPaymentEvent(engine, captured(a.razorpayOrderId, "pay_AAA", first.total, "card"));
    expect(repo.state.audit.filter((x) => x.event_type === "order.payment_received" && x.entity_id === first.orderId)).toHaveLength(1);
    expect(repo.state.onlinePayments[0]).toMatchObject({ status: "paid", method: "card" }); // the webhook adds the method the browser doesn't know

    const second = await confirmedOrder("owner@beta.test", "pay-key-0000000000009");
    const b = await start(second.s, second.orderId);
    await routeDealerPaymentEvent(engine, captured(b.razorpayOrderId, "pay_BBB", second.total));
    await pay(second.s, second.orderId, b.razorpayOrderId, "pay_BBB");
    expect(repo.state.audit.filter((x) => x.event_type === "order.payment_received" && x.entity_id === second.orderId)).toHaveLength(1);
    expect(repo.state.audit.some((x) => x.event_type === "order.payment_duplicate")).toBe(false);
  });

  it("unlocks the order once when both arrive at the very same moment", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    await Promise.all([pay(o.s, o.orderId, razorpayOrderId, "pay_RACE"), routeDealerPaymentEvent(engine, captured(razorpayOrderId, "pay_RACE", o.total)), pay(o.s, o.orderId, razorpayOrderId, "pay_RACE")]);
    expect(repo.state.audit.filter((x) => x.event_type === "order.payment_received")).toHaveLength(1);
    expect(repo.state.onlinePayments[0].status).toBe("paid");
    expect(repo.state.orders.find((x) => x.id === o.orderId)).toMatchObject({ payment_reference: "pay_RACE", payment_method: "razorpay" });
  });

  it("a payment that loses the race for the order is flagged and never overwrites the winner", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    // The engine reads the order as unpaid, and an admin marks it paid a moment later, before the engine writes.
    // (The first read of the order is the ownership check; the second is the one the payment is applied from.)
    const realGet = repo.getOrder.bind(repo);
    let reads = 0;
    repo.getOrder = async (id: string) => {
      const order = await realGet(id);
      if (id === o.orderId && ++reads === 2) {
        repo.state.orders = repo.state.orders.map((x) => (x.id === id ? { ...x, payment_received_at: clock.toISOString(), payment_method: "manual", payment_amount_paise: x.total_paise } : x));
      }
      return order;
    };
    const res = await pay(o.s, o.orderId, razorpayOrderId, "pay_SLOW");
    expect(res.duplicate).toBe(true);
    expect(repo.state.orders.find((x) => x.id === o.orderId)).toMatchObject({ payment_method: "manual", payment_reference: null });
    expect(repo.state.onlinePayments[0].status).toBe("paid_duplicate");
    expect(repo.state.audit.filter((x) => x.event_type === "order.payment_received")).toHaveLength(0);
    expect(repo.state.audit.filter((x) => x.event_type === "order.payment_duplicate")).toHaveLength(1);
  });

  it("finishes the job when an earlier request stopped after marking the payment but before unlocking the order", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    repo.state.onlinePayments[0] = { ...repo.state.onlinePayments[0], status: "paid", razorpay_payment_id: "pay_HALF", paid_at: clock.toISOString(), paid_via: "browser" };
    expect((await call(o.s, "orders.get", { id: o.orderId })).order.paymentLocked).toBe(true);
    await routeDealerPaymentEvent(engine, captured(razorpayOrderId, "pay_HALF", o.total));
    expect((await call(o.s, "orders.get", { id: o.orderId })).order.payment).toMatchObject({ reference: "pay_HALF" });
  });

  it("never applies an amount that isn't the order's, and flags it for the admin", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    const res = await routeDealerPaymentEvent(engine, captured(razorpayOrderId, "pay_SHORT", o.total - 100));
    expect(res).toEqual({ handled: true, ok: false, note: "dealer_payment_amount_mismatch" });
    expect((await call(o.s, "orders.get", { id: o.orderId })).order).toMatchObject({ paymentLocked: true, payment: null });
    expect(await events(o.orderId)).toContain("order.payment_amount_mismatch");
    expect(repo.state.onlinePayments[0].status).toBe("created");
  });

  it("leaves events that aren't about a dealer payment to the shop's own handling", async () => {
    const o = await confirmedOrder();
    await start(o.s, o.orderId);
    expect(await routeDealerPaymentEvent(engine, captured("order_SHOP123", "pay_SHOP", 5000))).toEqual({ handled: false, ok: true, note: null });
    expect(await routeDealerPaymentEvent(engine, { event: "payment.authorized", payload: { payment: { entity: { id: "pay_1", order_id: "order_FAKE001" } } } })).toEqual({ handled: false, ok: true, note: null });
    expect(await routeDealerPaymentEvent(engine, { event: "refund.processed", payload: {} })).toEqual({ handled: false, ok: true, note: null });
    expect(await routeDealerPaymentEvent(engine, { event: "payment.captured" })).toEqual({ handled: false, ok: true, note: null });
    expect((await call(o.s, "orders.get", { id: o.orderId })).order.paymentLocked).toBe(true);
  });
});

describe("a failed attempt", () => {
  it("is recorded for the admin, the dealer can pay again with the same Razorpay order, and the success replaces it", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    const failed = { event: "payment.failed", payload: { payment: { entity: { id: "pay_F1", order_id: razorpayOrderId, error_description: "Your bank declined the payment" } } } };
    expect(await routeDealerPaymentEvent(engine, failed)).toEqual({ handled: true, ok: true, note: null });
    await routeDealerPaymentEvent(engine, failed); // Razorpay may send it again
    const admins = await admin("orders.get", { id: o.orderId });
    expect(admins.onlinePayments[0]).toMatchObject({ status: "failed", failureReason: "Your bank declined the payment" });
    expect(admins.timeline.filter((t: any) => t.event === "order.payment_failed")).toHaveLength(1);
    expect((await call(o.s, "orders.get", { id: o.orderId })).timeline.map((t: any) => t.event)).not.toContain("order.payment_failed"); // not the dealer's business
    expect(admins.order.paymentLocked).toBe(true);

    const retry = await start(o.s, o.orderId);
    expect(retry.razorpayOrderId).toBe(razorpayOrderId);
    expect(payments.orders).toHaveLength(1);
    await pay(o.s, o.orderId, razorpayOrderId, "pay_F2");
    expect((await admin("orders.get", { id: o.orderId })).onlinePayments[0]).toMatchObject({ status: "paid", razorpayPaymentId: "pay_F2", failureReason: null });
  });
});

describe("money that arrives for an order that is already paid", () => {
  it("is flagged as a duplicate for a refund and never changes the order", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId); // the dealer opened the window...
    await admin("orders.setPayment", { id: o.orderId, received: true }); // ...Delite marked it paid by hand meanwhile...
    const res = await pay(o.s, o.orderId, razorpayOrderId, "pay_LATE"); // ...and the dealer paid anyway
    expect(res).toMatchObject({ paid: true, duplicate: true, order: { payment: { method: "manual", amountPaise: o.total, reference: null } } });
    const view = await admin("orders.get", { id: o.orderId });
    expect(view.onlinePayments[0]).toMatchObject({ status: "paid_duplicate", razorpayPaymentId: "pay_LATE" });
    expect(view.timeline.filter((t: any) => t.event === "order.payment_duplicate")).toHaveLength(1);
    await routeDealerPaymentEvent(engine, captured(razorpayOrderId, "pay_LATE", o.total)); // the webhook repeats it: still one flag
    expect((await admin("orders.get", { id: o.orderId })).timeline.filter((t: any) => t.event === "order.payment_duplicate")).toHaveLength(1);
    expect((await call(o.s, "orders.get", { id: o.orderId })).timeline.map((t: any) => t.event)).not.toContain("order.payment_duplicate");
    expect(repo.state.orders.find((x) => x.id === o.orderId)).toMatchObject({ payment_method: "manual", payment_reference: null });
  });
});

describe("what the admin can do about a payment", () => {
  it("marking a payment by hand records it as manual, for the whole total", async () => {
    const o = await confirmedOrder();
    await admin("orders.setPayment", { id: o.orderId, received: true });
    expect((await admin("orders.get", { id: o.orderId })).order.payment).toMatchObject({ method: "manual", amountPaise: o.total, reference: null });
    await expectCode(admin("orders.setPayment", { id: o.orderId, received: true }), "CONFLICT");
    await admin("orders.setPayment", { id: o.orderId, received: false });
    expect((await admin("orders.get", { id: o.orderId })).order).toMatchObject({ payment: null, paymentLocked: true });
    expect(repo.state.orders.find((x) => x.id === o.orderId)).toMatchObject({ payment_method: null, payment_amount_paise: null });
  });

  it("an order paid before online payment existed still shows how much was paid", async () => {
    const o = await confirmedOrder();
    repo.state.orders = repo.state.orders.map((x) => (x.id === o.orderId ? { ...x, payment_received_at: clock.toISOString() } : x)); // no method or amount saved
    expect((await admin("orders.get", { id: o.orderId })).order.payment).toMatchObject({ method: "manual", amountPaise: o.total });
  });

  it("cannot undo a payment the dealer made online: that money is refunded in Razorpay", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    await pay(o.s, o.orderId, razorpayOrderId);
    const err = await expectCode(admin("orders.setPayment", { id: o.orderId, received: false }), "CONFLICT");
    expect(err.message).toMatch(/Razorpay/);
    expect((await admin("orders.get", { id: o.orderId })).order.paymentLocked).toBe(false);
  });

  it("support staff can read the payment but not mark one", async () => {
    const o = await confirmedOrder();
    const { razorpayOrderId } = await start(o.s, o.orderId);
    await pay(o.s, o.orderId, razorpayOrderId);
    expect((await admin("orders.get", { id: o.orderId }, SUPPORT)).onlinePayments).toHaveLength(1);
    await expectCode(admin("orders.setPayment", { id: o.orderId, received: true }, SUPPORT), "FORBIDDEN");
  });
});
