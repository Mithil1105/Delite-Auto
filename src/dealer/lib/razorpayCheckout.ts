// Opens Razorpay's payment window for a dealer's order. The window is Razorpay's own (checkout.js), so card, UPI and
// bank details never touch Delite's page or servers. This only loads the script, opens the window, and reports how it
// ended: paid (with the three values the server checks), closed without paying, or could not be opened.
// See Documentations MD/dealer-online-payment.md.

import type { PayStart } from "./dealerApi";

interface RazorpayWindow {
  open: () => void;
  on: (event: string, handler: (response: unknown) => void) => void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayWindow;
  }
}

export const RAZORPAY_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

export type CheckoutResult =
  | { status: "paid"; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }
  | { status: "cancelled" }
  | { status: "unavailable" };

let loading: Promise<boolean> | null = null;
/** Loads Razorpay's script once. A failed load is forgotten, so the next click tries again. */
export function loadRazorpay(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (loading) return loading;
  loading = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT;
    script.async = true;
    script.onload = () => resolve(!!window.Razorpay);
    script.onerror = () => {
      script.remove();
      resolve(false);
    };
    document.body.appendChild(script);
  }).then((ok) => {
    if (!ok) loading = null;
    return ok;
  });
  return loading;
}

/** Razorpay wants a hex colour; the portal's accent is a CSS variable that may be anything. */
export function themeColor(): string {
  const fallback = "#1D3FD1";
  if (typeof document === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--dealer-accent").trim();
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
}

const clean = (v: string | null | undefined): string | undefined => (v && v.trim() ? v.trim() : undefined);

/**
 * Opens the window and waits until the dealer has paid or closed it. A failed attempt (declined card, wrong UPI pin)
 * does NOT end this: Razorpay keeps its window open so the dealer can try another way, and a later success still
 * resolves. `onFailed` is only told, to show a message.
 */
export async function openRazorpayCheckout(start: PayStart, opts: { onFailed?: (reason: string | null) => void } = {}): Promise<CheckoutResult> {
  if (!(await loadRazorpay()) || !window.Razorpay) return { status: "unavailable" };
  return new Promise<CheckoutResult>((resolve) => {
    let rzp: RazorpayWindow;
    try {
      rzp = new window.Razorpay!({
        key: start.keyId,
        amount: start.amountPaise,
        currency: start.currency,
        order_id: start.razorpayOrderId,
        name: "Delite Auto",
        description: start.description,
        prefill: { name: clean(start.prefill.name), email: clean(start.prefill.email), contact: clean(start.prefill.contact) },
        theme: { color: themeColor() },
        modal: { escape: true, confirm_close: true, ondismiss: () => resolve({ status: "cancelled" }) },
        handler: (response: unknown) => {
          const r = (response ?? {}) as { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string };
          if (r.razorpay_order_id && r.razorpay_payment_id && r.razorpay_signature) resolve({ status: "paid", razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature });
          else resolve({ status: "unavailable" });
        },
      });
      rzp.on("payment.failed", (response: unknown) => {
        const reason = (response as { error?: { description?: string } } | null)?.error?.description;
        opts.onFailed?.(reason ?? null);
      });
      rzp.open();
    } catch {
      resolve({ status: "unavailable" });
    }
  });
}
