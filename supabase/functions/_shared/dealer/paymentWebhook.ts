// supabase/functions/_shared/dealer/paymentWebhook.ts
//
// Razorpay webhook events that belong to a dealer's order payment. The razorpay-webhook function calls this first
// (after it has verified Razorpay's signature over the raw body); events for the shop's own payments are not
// recognised here, so it carries on with its usual handling. No Deno globals, so it is tested in Vitest.
// See Documentations MD/dealer-online-payment.md.

import type { DealerEngine } from "./engine.ts";

export interface RazorpayPaymentEvent {
  event: string;
  payload?: { payment?: { entity?: { id?: string; order_id?: string | null; amount?: number; method?: string; error_description?: string } } };
}

export interface DealerPaymentEventResult {
  /** True when the event was about a dealer order payment (so nothing else should handle it). */
  handled: boolean;
  /** False when it needs a person to look (e.g. the amount differs). Logged as a failed webhook event. */
  ok: boolean;
  note: string | null;
}

const NOT_OURS: DealerPaymentEventResult = { handled: false, ok: true, note: null };

export async function routeDealerPaymentEvent(engine: Pick<DealerEngine, "settleOnlinePayment" | "failOnlinePayment">, event: RazorpayPaymentEvent): Promise<DealerPaymentEventResult> {
  const payment = event.payload?.payment?.entity;
  if (!payment?.order_id) return NOT_OURS;

  if (event.event === "payment.captured") {
    if (!payment.id) return NOT_OURS;
    const amount = typeof payment.amount === "number" ? payment.amount : null;
    const res = await engine.settleOnlinePayment({ razorpayOrderId: payment.order_id, razorpayPaymentId: payment.id, amountPaise: amount, method: payment.method ?? null });
    if (!res.found) return NOT_OURS;
    if (res.mismatch) return { handled: true, ok: false, note: "dealer_payment_amount_mismatch" };
    return { handled: true, ok: true, note: res.duplicate ? "dealer_payment_duplicate" : null };
  }

  if (event.event === "payment.failed") {
    const res = await engine.failOnlinePayment({ razorpayOrderId: payment.order_id, reason: payment.error_description ?? null });
    return res.found ? { handled: true, ok: true, note: null } : NOT_OURS;
  }

  // payment.authorized, refunds, ...: nothing to do for a dealer payment, but they are still ours to acknowledge.
  return NOT_OURS;
}
