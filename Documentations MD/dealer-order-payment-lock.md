# Dealer orders: payment lock

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Stages after "Confirmed" stay locked until payment is received |
| File           | `Documentations MD/dealer-order-payment-lock.md` |
| Branch         | `jay/features/search-suggestions-and-dealer-payment-lock` |
| Owner          | Claude (for Jay) |
| Status         | Server live; pages not in main yet |
| Created        | 2026-12-26 |
| Last updated   | 2026-12-26 |

## Summary

After Delite confirms a dealer order, its next stages are blurred behind a lock. The dealer sees "Make payment".
The admin marks the payment as received, which unlocks the stages and the tracking form.

## Why

Owner request (2026-12-26): no order should move ahead before it is paid.

## Scope

Included: lock on the dealer's order page and the admin's order window, enforced on the server; "Mark payment as
received" and "Undo payment" (until a stage is set); order timeline, Activity tab, bell and live message to the dealer.
Not included: real online payment. "Make payment" only says it is coming soon. No email is sent.

## Implementation notes

- `paymentLocked` in `supabase/functions/_shared/dealer/engine.ts`: confirmed, no payment, and no stage set.
  Orders that already had a stage carry on.
- While locked, the stage stays "Confirmed" even if Odoo reports a shipment, and `orders.trackingUpdate` is refused.
- The lock applies to every dealer, including those with credit payment terms.
- `src/dealer/OrderStages.tsx` — stages with blur and lock, used on both sides.

## Interfaces / data

- `orders.setPayment` `{ id, received }` (admin, `orders.manage`).
- Order: `paymentReceivedAt`, `paymentLocked`.
- `dealer_orders.payment_received_at`, `payment_received_by`: migration `20261226170000_dealer_order_payment.sql`,
  rollback `20261226_dealer_order_payment_down.sql`.
- Events: `order.payment_received`, `order.payment_undone`.

## Dependencies

[dealer-order-tracking.md](dealer-order-tracking.md).

## Testing / verification

- `engine.e2e.test.ts`: lock, unlock, undo, permissions, older orders.
- Both screens in the browser with sample data. Not tried on a real order.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-26 | Claude | First version. |
