// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PayStart } from "./dealerApi";

const START: PayStart = { keyId: "rzp_test_abc", razorpayOrderId: "order_123", amountPaise: 456000, currency: "INR", orderNumber: "DLR-001001", description: "Order DLR-001001", prefill: { name: "Asha Shah", email: "asha@apex.test", contact: "" } };

type Options = Record<string, any>;
/** A stand-in for Razorpay's window: remembers how it was opened, and lets the test play what the dealer does in it. */
function fakeRazorpay() {
  const made: { options: Options; handlers: Record<string, (r: unknown) => void>; opened: boolean }[] = [];
  window.Razorpay = function (this: unknown, options: Options) {
    const entry = { options, handlers: {} as Record<string, (r: unknown) => void>, opened: false };
    made.push(entry);
    return { open: () => (entry.opened = true), on: (event: string, h: (r: unknown) => void) => (entry.handlers[event] = h) };
  } as unknown as typeof window.Razorpay;
  return made;
}

let checkout: typeof import("./razorpayCheckout");
beforeEach(async () => {
  vi.resetModules();
  delete window.Razorpay;
  document.body.innerHTML = "";
  checkout = await import("./razorpayCheckout");
});
afterEach(() => {
  delete window.Razorpay;
});

describe("openRazorpayCheckout", () => {
  it("opens Razorpay's window for the order the server made, with the key and amount it gave, and nothing secret", async () => {
    const made = fakeRazorpay();
    const result = checkout.openRazorpayCheckout(START);
    await vi.waitFor(() => expect(made[0]?.opened).toBe(true));
    expect(made[0].options).toMatchObject({ key: "rzp_test_abc", order_id: "order_123", amount: 456000, currency: "INR", name: "Delite Auto", description: "Order DLR-001001", prefill: { name: "Asha Shah", email: "asha@apex.test", contact: undefined }, theme: { color: "#1D3FD1" } });
    expect(JSON.stringify(made[0].options)).not.toMatch(/secret/i);
    made[0].options.modal.ondismiss();
    await expect(result).resolves.toEqual({ status: "cancelled" });
  });

  it("reports the three values the server checks when the dealer pays", async () => {
    const made = fakeRazorpay();
    const result = checkout.openRazorpayCheckout(START);
    await vi.waitFor(() => expect(made[0]?.opened).toBe(true));
    made[0].options.handler({ razorpay_order_id: "order_123", razorpay_payment_id: "pay_9", razorpay_signature: "sig" });
    await expect(result).resolves.toEqual({ status: "paid", razorpayOrderId: "order_123", razorpayPaymentId: "pay_9", razorpaySignature: "sig" });
  });

  it("keeps waiting after a failed attempt, because the dealer can pay another way in the same window", async () => {
    const made = fakeRazorpay();
    const onFailed = vi.fn();
    let ended = false;
    const result = checkout.openRazorpayCheckout(START, { onFailed }).then((r) => ((ended = true), r));
    await vi.waitFor(() => expect(made[0]?.opened).toBe(true));
    made[0].handlers["payment.failed"]({ error: { description: "Your bank declined the payment" } });
    await Promise.resolve();
    expect(onFailed).toHaveBeenCalledWith("Your bank declined the payment");
    expect(ended).toBe(false);
    made[0].options.handler({ razorpay_order_id: "order_123", razorpay_payment_id: "pay_10", razorpay_signature: "sig2" });
    await expect(result).resolves.toMatchObject({ status: "paid", razorpayPaymentId: "pay_10" });
  });

  it("does not treat an incomplete answer from the window as a payment", async () => {
    const made = fakeRazorpay();
    const result = checkout.openRazorpayCheckout(START);
    await vi.waitFor(() => expect(made[0]?.opened).toBe(true));
    made[0].options.handler({ razorpay_payment_id: "pay_11" });
    await expect(result).resolves.toEqual({ status: "unavailable" });
  });

  it("says unavailable when Razorpay's script can't be loaded, and a failed load is forgotten so the next click asks again", async () => {
    const append = vi.spyOn(document.body, "appendChild").mockImplementation(((node: HTMLScriptElement) => {
      queueMicrotask(() => node.onerror?.(new Event("error")));
      return node;
    }) as never);
    await expect(checkout.openRazorpayCheckout(START)).resolves.toEqual({ status: "unavailable" });
    await expect(checkout.openRazorpayCheckout(START)).resolves.toEqual({ status: "unavailable" });
    expect(append).toHaveBeenCalledTimes(2);
    expect((append.mock.calls[0][0] as HTMLScriptElement).src).toBe(checkout.RAZORPAY_SCRIPT);
    append.mockRestore();
  });

  it("uses the portal's accent colour only when it is a plain hex colour", () => {
    document.documentElement.style.setProperty("--dealer-accent", "#0a7a3b");
    expect(checkout.themeColor()).toBe("#0a7a3b");
    document.documentElement.style.setProperty("--dealer-accent", "rgb(1, 2, 3)");
    expect(checkout.themeColor()).toBe("#1D3FD1");
    document.documentElement.style.removeProperty("--dealer-accent");
  });
});
