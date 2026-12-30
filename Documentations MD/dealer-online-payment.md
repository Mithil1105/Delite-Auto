# Dealer orders: pay online with Razorpay

> Written for engineers reviewing the work and for AI assistants picking it up later. Deployed to the live Supabase
> project and merged to `main` on 2026-12-30. Read "Deployment (done)" before redeploying anything: the live
> `razorpay-webhook` is NOT the same as `main`'s copy.

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Dealer pays a confirmed order online (Razorpay); dealer and admin both see "Paid" with the amount |
| File           | `Documentations MD/dealer-online-payment.md` |
| Branch         | `preet/features/dealer-razorpay-payment` (cut from `main` at `8ea1dfa`) |
| Owner          | Claude (for Preet) |
| Status         | Deployed (database + `dealer-portal`, `admin-dealers`, `razorpay-webhook`) and merged to `main` on 2026-12-30. **No real Razorpay payment has been made yet** — the first live payment is the remaining proof. |
| Created        | 2026-12-30 |
| Last updated   | 2026-12-30 |

## Summary

After Delite confirms a dealer order, the dealer's order page shows **Make payment · ₹total**. The button used to say
"Online payment is coming soon". It now opens Razorpay (UPI, card, net banking). When the payment succeeds the order
unlocks by itself: the dealer sees a green "Payment received · ₹amount" box, and the admin sees **Paid · ₹amount ·
Razorpay** in the Dealer orders table and in the order window, with the Razorpay payment ID.

## Why

Owner request (2026-12-30): "make that button do payment, connect with Razorpay, and when the dealer pays the dealer can
see the payment done and then admin can see the status paid with the amount as well." Until now the only way to unlock a
confirmed order was the admin pressing "Mark payment as received" by hand ([dealer-order-payment-lock.md](dealer-order-payment-lock.md)).

## Scope

Included:
- Real Razorpay payment for a confirmed, unpaid dealer order, for the order's exact total.
- Server checks the payment before anything unlocks (signature), plus a webhook as a backup if the dealer closes the tab.
- Dealer: payment box states (due, paying, cancelled, declined, confirming, paid), "Paid" / "Payment due" pill on the orders list.
- Admin: Payment column (Paid · amount · Razorpay / Marked by Delite / Payment due), paid box with payment ID, list of
  every online attempt (failed, paid, paid twice), red refund warning for a double payment, Activity log texts.
- "Mark payment as received" stays, for bank transfers. A payment made through Razorpay cannot be undone from the admin.

Not included:
- No email or WhatsApp is sent when a payment arrives (the dealer gets the existing live toast, bell and timeline entry).
- Refunds: done in the Razorpay dashboard. The admin screen only warns when one is needed.
- Part payments, payment links, saved cards, credit-limit changes, writing the payment into an Odoo invoice.
- The shop's own checkout and Odoo's checkout (see [odoo-checkout-razorpay.md](odoo-checkout-razorpay.md)) are untouched.

## How it works

1. **Start** — dealer clicks the button. `dealer-portal` action `orders.payStart` checks the order is the dealer's own, confirmed,
   unpaid and locked, and that Razorpay is configured. It creates a Razorpay order for `order.total_paise` (the amount comes
   from the database, never from the browser) and returns the public key id, the Razorpay order id and the dealer's name for prefill.
   If the dealer already has an open attempt of the same amount it is reused, so a second click never makes a second Razorpay order.
2. **Pay** — `src/dealer/lib/razorpayCheckout.ts` loads `checkout.razorpay.com/v1/checkout.js` and opens the window.
3. **Confirm** — on success the browser sends the three Razorpay ids to `orders.payConfirm`. The server recomputes the HMAC
   (`razorpay_order_id|razorpay_payment_id`) with the key secret, checks the attempt belongs to this dealer and order, then
   settles the order: `payment_received_at`, `payment_method = razorpay`, `payment_amount_paise`, `payment_reference`.
   It also writes the timeline/audit event, the bell entry and the live message to the dealer's other open tabs and to the admin.
4. **Backup** — Razorpay calls the existing `razorpay-webhook` function (`payment.captured` / `payment.failed`). The function
   first offers the event to the dealer engine (`routeDealerPaymentEvent`); if the Razorpay order is not a dealer one it
   falls through to the shop's handling, unchanged. So an order is paid even if the tab was closed or the network dropped
   after the bank took the money.

### Rules the server enforces (all covered by tests)

- Charged amount = the order total, always. Browser-supplied amounts are ignored.
- Paid once: the order is claimed with a conditional update (`payment_received_at IS NULL`), so the browser confirmation,
  the webhook and a double click can arrive in any order or at the same time and only one wins. A half-finished earlier
  request is completed by the next one.
- Money for an order that is already paid is recorded as `paid_duplicate`, audited as `order.payment_duplicate` (admin only),
  and flagged in red on the admin order window so it can be refunded in Razorpay.
- A webhook whose amount differs from the order total is never applied; it is audited as `order.payment_amount_mismatch`.
- A bad signature is refused and audited as `security.denied`. Another dealer's order or payment id answers "not found".
- A failed attempt can be retried; it does not lock the order.
- The admin "Undo payment" works only on payments marked by hand, never on a Razorpay payment.
- The admin's "Preview as dealer" shows the page but the button is disabled (the preview is read-only on the server too).

## Implementation notes

Server (`supabase/functions/_shared/dealer/`):
- `engine.ts` — `orders.payStart`, `orders.payConfirm` (dealer); `orderView` now carries `payment`; admin `orders.get` also returns
  `onlinePayments`; admin `orders.setPayment` rewritten to use the conditional update and to refuse undoing a Razorpay payment;
  `settleOnlinePayment` / `failOnlinePayment` exposed for the webhook; shared `settlePayment()` used by browser and webhook.
- `ports.ts`, `types.ts`, `errors.ts` — new `PaymentPort`, repo methods for payment attempts, `OnlinePaymentRow`, error code `PAYMENT_UNAVAILABLE` (503).
- `razorpayPort.ts` — talks to Razorpay (create order, verify signature). Reads the same `RAZORPAY_*` secrets as the shop.
- `paymentWebhook.ts` — decides whether a webhook event belongs to a dealer payment.
- `supabaseRepo.ts`, `memory.ts` — real and in-memory implementations (the tests run the same engine on the in-memory one).
- `deps.ts` — plugs the Razorpay port into the engine.
- `supabase/functions/razorpay-webhook/index.ts` — +12 lines: offer `payment.captured` / `payment.failed` to the dealer engine first.

Front end:
- `src/dealer/pages/Orders.tsx` — `PaymentDue` (the button and its states), `PaidNote`, pill in the orders list.
- `src/dealer/lib/razorpayCheckout.ts` — script loader and window wrapper (resolves `paid`, `cancelled` or `unavailable`; a
  bank decline keeps the window open for a retry and shows the reason). Uses the portal's accent colour.
- `src/dealer/lib/dealerApi.ts`, `src/dealer/ui.tsx` (`PaymentPill`).
- `src/admin/pages/dealers/DealerTabs.tsx`, `adminDealerApi.ts`, `activityText.ts` — admin table column, paid box, attempts panel, activity texts.
- `vercel.json` (dealer host rule only) — the dealer site's strict content-security policy now allows Razorpay:
  `script-src` + `https://checkout.razorpay.com`; `frame-src` + `https://api.razorpay.com https://checkout.razorpay.com`;
  `connect-src` + `https://api.razorpay.com https://lumberjack.razorpay.com`; `Permissions-Policy: payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")` (was `payment=()`).
  **Without this deploy the button opens nothing on the live dealer site.**

Not modified on purpose: `_shared/payments/razorpay.ts` and `finalize.ts` (the shop's code, being changed on another branch).

## Interfaces / data

Migration `supabase/migrations/20261230100000_dealer_order_online_payment.sql` (rollback
`supabase/rollbacks/20261230_dealer_order_online_payment_down.sql`):
- `dealer_orders`: new columns `payment_method` (`razorpay` | `manual`), `payment_amount_paise`, `payment_reference`.
- New table `dealer_order_payments`: one row per attempt — `dealer_id`, `dealer_order_id`, `amount_paise`, `currency`,
  `razorpay_order_id` (unique), `razorpay_payment_id` (unique), `status` (`created` | `paid` | `failed` | `paid_duplicate`),
  `method`, `failure_reason`, `paid_via` (`browser` | `webhook`), timestamps. Row-level security on, all access revoked from
  `anon`/`authenticated`; only the Edge Functions (service role) touch it.
- View `admin_dealer_orders` re-created (`create or replace`) so the admin list sees the new columns.
- Existing paid orders (marked by hand before) read as `manual` with the order total; nothing is rewritten.

API (`dealer-portal`): `orders.payStart { id }` → `{ keyId, razorpayOrderId, amountPaise, currency, orderNumber, description, prefill }`;
`orders.payConfirm { id, razorpayOrderId, razorpayPaymentId, razorpaySignature }` → `{ paid, duplicate, order }`.
Order objects gain `payment: { method, amountPaise, reference, receivedAt } | null`.
Events: `order.payment_received` (now with amount, method, payment id), `order.payment_failed`, and admin-only `order.payment_duplicate`, `order.payment_amount_mismatch`.

## Dependencies

- Supabase secrets already used by the shop: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. No new variable.
  If they are missing, the button answers "Online payment isn't available right now. Please contact Delite…" (503) instead of failing silently.
- Razorpay webhook already points at `razorpay-webhook` and is subscribed to `payment.captured` and `payment.failed` — no dashboard change.
- Builds on [dealer-order-payment-lock.md](dealer-order-payment-lock.md) (the lock, realtime message, bell) and [razorpay-payment-architecture.md](razorpay-payment-architecture.md).
- Secrets never appear in the front end or in this repo.

## Deployment (done 2026-12-30, in this order)

1. **Database.** Migration `20261230100000_dealer_order_online_payment.sql` applied to the live project through the Supabase management API
   and recorded in `supabase_migrations.schema_migrations`. Checked afterwards: `dealer_order_payments` exists with row-level security on,
   `anon` and `authenticated` cannot read it, the service role can; the three new `dealer_orders` columns exist; `admin_dealer_orders` still has
   `security_invoker` and still shows all 14 orders; no existing order got a payment method. Orders marked paid by hand before this feature
   have no method stored — the code treats a missing method as "manual" (`engine.ts` `?? "manual"`), so they still read "Marked by Delite".
2. **`dealer-portal` (v46 → v47) and `admin-dealers` (v67 → v68).** Before deploying, the live source of both was downloaded and compared with `origin/main`:
   byte-identical, so deploying from this branch adds only this feature. After deploying, the live source was downloaded again and equals the branch.
   `verify_jwt` is still on; a call without a sign-in answers 401.
3. **`razorpay-webhook` (v18 → v19).** The live copy was ahead of `main` (it was deployed from `preet/features/razorpay-checkout`; 9 shared
   files differ: `finalize.ts`, `razorpay.ts`, `placeOdooOrder.ts`, `catalog.ts`, `client.ts`, `checkoutErrors.ts`, plus `orderLine.ts` / `finalizeCore.ts`
   that `main` does not have). So it was built **from the live source**: live files untouched, the dealer engine files added, and the dealer hook added to the
   live `index.ts` (3 imports + one block before the `switch`; it logs with the live signature, i.e. event id and payment id, like the shop code does).
   `deno check` of that bundle shows only the 2 old `UnconfiguredOdoo` errors; the 35-check webhook run was repeated against exactly this bundle (all pass,
   after giving the stand-in database the two columns the live `payment_webhook_events` table has and `main`'s migrations do not); the deployed source
   was downloaded and equals the bundle. `verify_jwt` stays off. **`main`'s own `razorpay-webhook/index.ts` still differs from live. Do not deploy that function from
   `main` until `preet/features/razorpay-checkout` is merged; if it must be redeployed, start from the live source and keep the dealer hook.**
4. **Websites.** The `vercel.json` security-policy change (Razorpay allowed on the dealer host) goes out with the merge to `main`.
5. **Still to do:** the first live test = a real, small payment the owner agrees to (live keys move real money), then refund it in Razorpay if needed.

Code note made while deploying: `RazorpayPaymentEvent.order_id` in `paymentWebhook.ts` now also accepts `null` (the live webhook's payload type allows it).

## Testing / verification

Automated (all run on 2026-12-30):
- `supabase/functions/_shared/dealer/engine.payment.test.ts` — 22 tests: refused until confirmed, exact total, reuse of the open
  attempt, unavailable cases, other dealer's order, valid/bad signature, wrong-order payment, repeat confirm, webhook alone,
  browser+webhook in both orders and at once, lost race, half-finished recovery, amount mismatch, failed-then-retry,
  duplicate payment, admin manual payment, cannot undo a Razorpay payment, read-only support role.
- `engine.idor.test.ts` — both new actions listed; another dealer gets "not found".
- `src/dealer/lib/razorpayCheckout.test.ts` (6), `src/dealer/pages/PaymentDue.test.tsx` (10: states, double-click, cancel, decline
  reason, server message, window blocked, confirm fails → "your payment went through, don't pay again" + polling, preview disabled),
  `src/admin/pages/dealers/OrdersPanelPayment.test.tsx` (6: table column, window for due / online / manual / failed / paid-twice).
- Mutation checks: removing the signature check, the conditional "paid once" update, or letting Undo show for online payments each makes a test fail.
- Full run: `npx vitest run` → 108 files, **703 passed, 1 skipped, 1 failed**. The one failure is
  `src/lib/odooCheckoutHandoff.test.ts` ("round-trips" test expects `www.deliteauto.com`, the local `.env.local` says `shop.deliteauto.com`);
  it fails identically in the main working folder and does not touch this work.
- `npx tsc -b` and `npx tsc --noEmit -p tsconfig.server.json` clean; `npm run build` and `npm run build:dealer` succeed; oxlint: the changed files show exactly the warnings they already had on `main` (counted against `origin/main`), the new files show none.

In a real browser (headless Chrome, **every server answer mocked, a fake Razorpay window** — nothing real contacted):
- Dealer, 1280px and 390px: orders list pills; unpaid page with the button; cancel → "Nothing was charged"; bank decline → reason kept;
  success → green box with amount, "Paid online with Razorpay", payment ID, button gone; confirm call fails → "went through" message,
  then flips to paid by itself once the server settles it; already-paid pages; no sideways scroll on a phone; no page errors.
- Admin, 1440px and 390px: Payment column, window for online / manual / unpaid orders, attempts list, red refund warning; no page errors.

**Real-runtime check (2026-12-30, after the first version of this doc).** A local stand-in for Supabase was built from the repo's own
migrations on real Postgres (PGlite), behind a PostgREST-style HTTP layer, plus a fake Razorpay API. The three real functions
(`razorpay-webhook`, `dealer-portal`, `admin-dealers`) were run unmodified under Deno 2.9 and sent real HTTP requests; webhook bodies were
signed exactly as Razorpay signs them (HMAC-SHA256 over the raw body). Every key and secret was a made-up local value. Results:
- Migration on real Postgres, on top of the whole real migration chain: **33 checks pass** — constraints, unique Razorpay ids, the admin view keeps
  its old column order and `security_invoker` and still hides recycled orders, `anon`/`authenticated` are denied and the service role allowed,
  a second run is harmless, the rollback restores the old view and keeps earlier payment data, and the migration applies again after a rollback.
- `razorpay-webhook`: **35 checks pass** — forged, unsigned, tampered and non-JSON requests are refused with no database writes; a signed
  `payment.captured` marks the order paid (time, method, amount, reference), writes the audit entry and sends both realtime messages; a replay and
  three simultaneous deliveries change nothing; a wrong amount is never applied; a failed attempt followed by a good one works; money arriving after
  a manual payment is flagged `paid_duplicate`; the shop's events (unknown order, refund, authorized, unknown types) still answer 200 as before; when the
  database fails half way the function answers 500 and Razorpay's retry finishes the job exactly once.
- `dealer-portal` + `admin-dealers` + webhook together: **46 checks pass** — sign-in required; another dealer's order gives 404; an unconfirmed order is
  refused; Razorpay is called with the right credentials for exactly the order total whatever the browser sends, with auto-capture and the order number as receipt;
  a second click re-uses the same Razorpay order; forged, wrong-secret and wrong-payment-id signatures are refused (422) with a security audit entry;
  a dealer cannot mark an order paid; a valid confirmation pays once and a replay is harmless; browser-first and webhook-first both end paid once;
  Razorpay's API being down gives a clean 503 and no stuck row; the admin list and window show method, amount, payment id and every attempt; an admin cannot undo
  a Razorpay payment; the support role is refused; a manual payment followed by an online one is flagged for refund; no secret appears in any response or log.
- Mutation checks at this level: switching off the dealer hook in the webhook made 17 checks fail; making the server accept any payment signature made 9 fail.
- `deno check` of the three functions with real Deno types: only 2 errors, both in the `UnconfiguredOdoo` fallback class in `deps.ts`, both already on `main`
  (it lacks `allWebsiteProducts` and returns the wrong type from `getDelivery`; this only matters when Odoo is not configured). Not part of this work; left alone.
- Live endpoint probes (no data stored): before the deploy `razorpay-webhook` answered **400 "Invalid signature"** to a bad signature and **405** to a GET; after deploying v19
  it still does, so the new bundle (with the dealer engine imports) starts on the live runtime, needs no login token (`verify_jwt = false`) and has its webhook secret.
  `dealer-portal` and `admin-dealers` answer 401 without a sign-in and the dealer portal's CORS pre-flight answers 200.
- After the deploy: the full suite was run again (108 files, 703 passed, the same single `odooCheckoutHandoff` failure), `tsc -b`, the server `tsc`, `npm run build` and
  `npm run build:dealer` pass, and no key or token text appears in the built files.
- These scripts are not in the repo (they need Deno and PGlite, which are not project dependencies). They can be added under `scripts/` on request.

**Still not tested:** the real Razorpay checkout window and `checkout.js`, a real bank/UPI payment, Razorpay actually delivering a webhook to the live URL
(the first live payment does that), Supabase's own PostgREST/Auth/Realtime servers (a stand-in was used), and the live security policy (CSP) on the dealer site.

## Known issues / follow-ups

- Razorpay limits (UPI/card amounts) may block very large B2B totals; those dealers can pay by bank transfer and the admin presses "Mark payment as received".
- No email/WhatsApp on payment yet.
- A refund is manual in the Razorpay dashboard; the order stays "Paid" afterwards (no refund tracking).
- Every live message to the dealer's open tabs prints "Realtime send() is automatically falling back to REST API … will be deprecated" (supabase-js). This is the
  existing behaviour of the older payment-lock message too and works today. If a future supabase-js removes the fallback, the one place to change is
  `SupabaseRealtime.publish` in `deps.ts` (use `httpSend()`).
- The webhook for a payment the browser already confirmed is a harmless no-op; for a Razorpay order the dealer engine does not know, the shop's handling runs.
- After testing with the live keys: the Live Razorpay secret and the Supabase access token were pasted into a chat earlier — rotate/revoke them.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-30 | Claude | First version: server, dealer page, admin screens, CSP, tests. Nothing deployed. |
| 2026-12-30 | Claude | Ran the real functions under Deno and the migration on real Postgres against a local stand-in backend (33 + 35 + 46 checks, plus mutation checks); probed the live webhook endpoint. Testing section rewritten. No product code changed. |
| 2026-12-30 | Claude | Deployed: migration applied to the live database, `dealer-portal` v47, `admin-dealers` v68, `razorpay-webhook` v19 (built on the live source plus the dealer hook). `paymentWebhook.ts` accepts a `null` order id. Merged to `main`. Deployment and Testing sections rewritten. |
