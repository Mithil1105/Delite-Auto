// @vitest-environment jsdom
// What the admin sees of a dealer's payment: the orders table says paid or due (with the amount),
// and an order's window shows how it was paid, the Razorpay payment id, and every online attempt.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const { api } = vi.hoisted(() => ({ api: { orders: vi.fn(), order: vi.fn() } }));
vi.mock("./adminDealerApi", async (orig) => ({ ...(await orig<typeof import("./adminDealerApi")>()), adminDealers: api }));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ adminRole: "owner" }) }));
vi.mock("../../../dealer/lib/realtime", () => ({ useAdminPendingOrdersRealtime: () => undefined }));

import { OrdersPanel } from "./DealerTabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base = {
  dealerId: "d1", dealerName: "Asha Motors", dealerCode: "D-001", status: "confirmed", odooOrderName: "S00001", subtotalPaise: 400000, taxPaise: 56000, shippingPaise: 0, totalPaise: 456000,
  shippingAddress: { name: "Asha", city: "Surat" }, poReference: null, notes: null, rejectionReason: null, tracking: null, syncPending: false,
  createdAt: "2026-12-29T09:00:00Z", updatedAt: "2026-12-29T10:00:00Z", paymentReceivedAt: null, payment: null, paymentLocked: false,
};
const due = { ...base, id: "o-due", orderNumber: "DLR-1", paymentLocked: true };
const online = { ...base, id: "o-online", orderNumber: "DLR-2", paymentReceivedAt: "2026-12-30T05:00:00Z", payment: { method: "razorpay", amountPaise: 456000, reference: "pay_RealOne123", receivedAt: "2026-12-30T05:00:00Z" } };
const manual = { ...base, id: "o-manual", orderNumber: "DLR-3", paymentReceivedAt: "2026-12-30T06:00:00Z", payment: { method: "manual", amountPaise: 456000, reference: null, receivedAt: "2026-12-30T06:00:00Z" } };
const placed = { ...base, id: "o-new", orderNumber: "DLR-4", status: "quotation" };
const rows = [due, online, manual, placed];

const attempt = (over: object) => ({ id: "a1", amountPaise: 456000, status: "paid", method: "upi", failureReason: null, razorpayOrderId: "order_1", razorpayPaymentId: "pay_RealOne123", paidAt: "2026-12-30T05:00:00Z", createdAt: "2026-12-30T04:59:00Z", ...over });
let attempts: Record<string, object[]> = {};

let root: Root | null = null;
let host: HTMLElement;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  document.body.innerHTML = "";
});

async function show() {
  api.orders.mockResolvedValue({ rows, total: rows.length, page: 1, pageSize: 100 });
  api.order.mockImplementation(async (id: string) => ({ order: rows.find((r) => r.id === id), items: [], deliveries: [], milestone: "confirmed", timeline: [], onlinePayments: attempts[id] }));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  await act(async () => root!.render(<MemoryRouter><OrdersPanel showDealer={false} /></MemoryRouter>));
  await settle();
  const rowFor = (n: string) => [...host.querySelectorAll("tbody tr")].find((tr) => tr.textContent?.includes(n))!;
  const open = async (n: string) => { await act(async () => (rowFor(n) as HTMLElement).click()); await settle(); };
  const modal = () => document.body.textContent ?? "";
  const hasButton = (label: string) => [...document.body.querySelectorAll("button")].some((b) => b.textContent?.trim() === label);
  return { rowFor, open, modal, hasButton };
}

describe("admin: orders table", () => {
  it("says Payment due, Paid with the amount, and how it was paid", async () => {
    attempts = {};
    const ui = await show();
    expect(ui.rowFor("DLR-1").textContent).toContain("Payment due");
    expect(ui.rowFor("DLR-2").textContent).toContain("Paid · ₹4,560.00");
    expect(ui.rowFor("DLR-2").textContent).toContain("Razorpay");
    expect(ui.rowFor("DLR-3").textContent).toContain("Paid · ₹4,560.00");
    expect(ui.rowFor("DLR-3").textContent).toContain("Marked by Delite");
    // An order that was only just placed has no payment status yet.
    expect(ui.rowFor("DLR-4").textContent).not.toMatch(/Paid|Payment due/);
  });
});

describe("admin: an order's window", () => {
  it("a waiting order offers 'Mark payment as received' for a bank transfer", async () => {
    attempts = {};
    const ui = await show();
    await ui.open("DLR-1");
    expect(ui.modal()).toContain("Payment is not done yet");
    expect(ui.hasButton("Mark payment as received")).toBe(true);
  });

  it("an online payment shows the amount, 'Online with Razorpay' and the payment id — and can't be undone here", async () => {
    attempts = { "o-online": [attempt({})] };
    const ui = await show();
    await ui.open("DLR-2");
    const t = ui.modal();
    expect(t).toContain("Paid · ₹4,560.00");
    expect(t).toContain("Online with Razorpay");
    expect(t).toContain("Razorpay payment ID pay_RealOne123");
    expect(ui.hasButton("Undo payment")).toBe(false);
    expect(ui.hasButton("Mark payment as received")).toBe(false);
    expect(t).toContain("Online payments (Razorpay)");
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
  });

  it("a payment Delite marked by hand can still be undone", async () => {
    attempts = {};
    const ui = await show();
    await ui.open("DLR-3");
    expect(ui.modal()).toContain("Marked as received by Delite");
    expect(ui.hasButton("Undo payment")).toBe(true);
    expect(ui.modal()).not.toContain("Online payments (Razorpay)");
  });

  it("lists a failed try next to the successful one, with the reason", async () => {
    attempts = { "o-online": [attempt({ id: "a2", status: "failed", failureReason: "Your bank declined the payment", razorpayPaymentId: "pay_Failed1", paidAt: null }), attempt({})] };
    const ui = await show();
    await ui.open("DLR-2");
    const t = ui.modal();
    expect(t).toContain("Failed");
    expect(t).toContain("Your bank declined the payment");
    expect(t).toContain("Paid");
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
  });

  it("warns, in red, to refund when money arrived twice", async () => {
    attempts = { "o-online": [attempt({}), attempt({ id: "a3", status: "paid_duplicate", razorpayPaymentId: "pay_Twice9", paidAt: "2026-12-30T05:30:00Z" })] };
    const ui = await show();
    await ui.open("DLR-2");
    const alert = document.body.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Money arrived twice");
    expect(alert?.textContent).toContain("Razorpay dashboard");
    expect(ui.modal()).toContain("Paid twice: refund needed");
    expect(ui.modal()).toContain("pay_Twice9");
  });
});
