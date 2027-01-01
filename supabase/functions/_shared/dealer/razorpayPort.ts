// supabase/functions/_shared/dealer/razorpayPort.ts
//
// The real PaymentPort: Razorpay for a dealer's order payment. Deno-only (reads the keys from Deno.env),
// so it is imported by the Edge Functions and never by the engine or its tests (those use FakePayments).
// It uses the same RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET as the shop checkout. The secret never leaves the
// server: the browser gets the public key id and a Razorpay order id, nothing else.
// See Documentations MD/dealer-online-payment.md.

import { getRazorpayConfig, verifyPaymentSignature } from "../payments/razorpay.ts";
import type { PaymentPort } from "./ports.ts";

export class RazorpayDealerPayments implements PaymentPort {
  configured(): boolean {
    return getRazorpayConfig() !== null;
  }

  keyId(): string {
    const config = getRazorpayConfig();
    if (!config) throw new Error("Razorpay is not configured");
    return config.keyId;
  }

  async createOrder({ amountPaise, receipt, notes }: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<{ razorpayOrderId: string }> {
    const config = getRazorpayConfig();
    if (!config) throw new Error("Razorpay is not configured");
    if (!Number.isInteger(amountPaise) || amountPaise < 100) throw new Error("Invalid amount");
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${config.keyId}:${config.keySecret}`)}`, "Content-Type": "application/json" },
      // payment_capture: 1 = captured on success, so a paid order never sits "authorized" and expires.
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes, payment_capture: 1 }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Razorpay order creation failed (${res.status}): ${text.slice(0, 300)}`);
    }
    const order = (await res.json()) as { id?: string; amount?: number };
    if (!order.id || order.amount !== amountPaise) throw new Error("Razorpay returned an order that doesn't match the request");
    return { razorpayOrderId: order.id };
  }

  async verifySignature({ razorpayOrderId, razorpayPaymentId, signature }: { razorpayOrderId: string; razorpayPaymentId: string; signature: string }): Promise<boolean> {
    const config = getRazorpayConfig();
    if (!config) return false;
    return verifyPaymentSignature(config, razorpayOrderId, razorpayPaymentId, signature);
  }
}
