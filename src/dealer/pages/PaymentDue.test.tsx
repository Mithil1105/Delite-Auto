// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PayStart } from "../lib/dealerApi";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const api = vi.hoisted(() => ({ payStart: vi.fn(), payConfirm: vi.fn() }));
const checkout = vi.hoisted(() => ({ openRazorpayCheckout: vi.fn() }));
const preview = vi.hoisted(() => ({ on: false }));
vi.mock("../lib/dealerApi", async (orig) => ({ ...(await orig<typeof import("../lib/dealerApi")>()), dealerApi: api }));
vi.mock("../lib/razorpayCheckout", () => checkout);
vi.mock("../lib/transport", async (orig) => ({ ...(await orig<typeof import("../lib/transport")>()), isDealerPreview: () => preview.on }));

import { ApiError } from "../lib/transport";
import { money } from "../ui";
import { PaymentDue } from "./Orders";

const ORDER = { id: "11111111-1111-4111-8111-111111111111", totalPaise: 456000 };
const START: PayStart = { keyId: "rzp_test_abc", razorpayOrderId: "order_123", amountPaise: 456000, currency: "INR", orderNumber: "DLR-001001", description: "Order DLR-001001", prefill: { name: "Asha", email: null, contact: null } };
const PAID = { status: "paid", razorpayOrderId: "order_123", razorpayPaymentId: "pay_9", razorpaySignature: "sig" } as const;

let cleanup = () => {};
let refresh: ReturnType<typeof vi.fn>;
let onPaid: ReturnType<typeof vi.fn>;
beforeEach(() => {
  api.payStart.mockReset().mockResolvedValue(START);
  api.payConfirm.mockReset().mockResolvedValue({ paid: true, duplicate: false, order: {} });
  checkout.openRazorpayCheckout.mockReset().mockResolvedValue(PAID);
  preview.on = false;
  refresh = vi.fn();
  onPaid = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function show() {
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  await act(async () => root.render(<PaymentDue order={ORDER} refresh={refresh} onPaid={onPaid} />));
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  const button = () => el.querySelector("button")!;
  const text = () => el.textContent ?? "";
  const click = () => act(async () => button().click());
  return { el, button, text, click };
}

describe("the Make payment button", () => {
  it("shows the order total on the button", async () => {
    const ui = await show();
    expect(ui.button().textContent).toContain(`Make payment · ${money(456000)}`);
    expect(ui.button().disabled).toBe(false);
  });

  it("starts the payment, opens Razorpay's window, confirms what it returns and tells the page it is paid", async () => {
    const ui = await show();
    await ui.click();
    expect(api.payStart).toHaveBeenCalledWith(ORDER.id);
    expect(checkout.openRazorpayCheckout).toHaveBeenCalledWith(START, expect.objectContaining({ onFailed: expect.any(Function) }));
    expect(api.payConfirm).toHaveBeenCalledWith(ORDER.id, { razorpayOrderId: "order_123", razorpayPaymentId: "pay_9", razorpaySignature: "sig" });
    expect(onPaid).toHaveBeenCalledWith(false);
  });

  it("passes on that the payment was a second one for an order that was already paid", async () => {
    api.payConfirm.mockResolvedValue({ paid: true, duplicate: true, order: {} });
    const ui = await show();
    await ui.click();
    expect(onPaid).toHaveBeenCalledWith(true);
  });

  it("is disabled while the window is open, so it can't be started twice", async () => {
    let close: (r: unknown) => void = () => {};
    checkout.openRazorpayCheckout.mockReturnValue(new Promise((resolve) => (close = resolve)));
    const ui = await show();
    await ui.click();
    expect(ui.button().disabled).toBe(true);
    expect(ui.button().textContent).toContain("Waiting for payment");
    await act(async () => close({ status: "cancelled" }));
    expect(ui.button().disabled).toBe(false);
    expect(api.payStart).toHaveBeenCalledTimes(1);
  });

  it("says nothing was charged when the dealer closes the window, and confirms nothing", async () => {
    checkout.openRazorpayCheckout.mockResolvedValue({ status: "cancelled" });
    const ui = await show();
    await ui.click();
    expect(ui.text()).toContain("Payment cancelled. Nothing was charged.");
    expect(api.payConfirm).not.toHaveBeenCalled();
    expect(onPaid).not.toHaveBeenCalled();
    expect(ui.button().disabled).toBe(false);
  });

  it("keeps a failed attempt's reason on screen after the dealer closes the window", async () => {
    checkout.openRazorpayCheckout.mockImplementation(async (_start: PayStart, opts: { onFailed: (r: string | null) => void }) => {
      opts.onFailed("Your bank declined the payment");
      return { status: "cancelled" };
    });
    const ui = await show();
    await ui.click();
    expect(ui.text()).toContain("Your bank declined the payment");
    expect(ui.text()).not.toContain("Nothing was charged");
    expect(ui.el.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("shows the server's words when a payment can't be started, and never opens the window", async () => {
    api.payStart.mockRejectedValue(new ApiError("PAYMENT_UNAVAILABLE", "Online payment isn't available right now. Please contact Delite to pay for this order."));
    const ui = await show();
    await ui.click();
    expect(ui.text()).toContain("Online payment isn't available right now");
    expect(checkout.openRazorpayCheckout).not.toHaveBeenCalled();
    expect(ui.button().disabled).toBe(false);
  });

  it("says so when the payment window can't open (script blocked or offline)", async () => {
    checkout.openRazorpayCheckout.mockResolvedValue({ status: "unavailable" });
    const ui = await show();
    await ui.click();
    expect(ui.text()).toContain("payment window couldn't open");
    expect(api.payConfirm).not.toHaveBeenCalled();
  });

  it("when the payment is made but can't be confirmed from here, says it went through, asks not to pay again, and keeps checking for a minute", async () => {
    vi.useFakeTimers();
    api.payConfirm.mockRejectedValue(new ApiError("NETWORK", "Couldn't reach the server"));
    const ui = await show();
    await ui.click();
    expect(ui.text()).toContain("Your payment went through");
    expect(ui.text()).toContain("don't pay again");
    expect(ui.button().disabled).toBe(true);
    expect(onPaid).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(5000));
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(5000 * 20));
    expect(refresh).toHaveBeenCalledTimes(12); // then it stops asking
  });

  it("is switched off in the admin's preview", async () => {
    preview.on = true;
    const ui = await show();
    expect(ui.button().disabled).toBe(true);
    expect(ui.text()).toContain("preview");
    await ui.click();
    expect(api.payStart).not.toHaveBeenCalled();
  });
});
