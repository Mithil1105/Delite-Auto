import { useEffect, useState } from "react";
import { Pager } from "../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../components/ui/usePaging";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock, CreditCard, Lock, RotateCcw } from "lucide-react";
import { dealerApi, type OrderSummary } from "../lib/dealerApi";
import { openRazorpayCheckout } from "../lib/razorpayCheckout";
import { OrderStages } from "../OrderStages";
import { OrderTimeline } from "../OrderTimeline";
import { OrderItemImages } from "../OrderItemImages";
import { useDealerOrderRealtime } from "../lib/realtime";
import { ApiError, isDealerPreview } from "../lib/transport";
import { useMe } from "../DealerShell";
import { useOrderDetail } from "../lib/useOrderDetail";
import { btnOutline, btnPrimary, EmptyState, ErrorState, formatDateTime, money, OrderStatusBadge, PageLoading, PaymentPill, Spinner, useApi } from "../ui";

/** Orders asked for at once. */
const BLOCK_SIZE = 100;

export function Orders() {
  const { me } = useMe();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const setPage = (n: number, replace = false) => setParams({ ...(params.get("status") ? { status: params.get("status")! } : {}), page: String(n) }, { replace });
  const status = params.get("status") ?? "";
  const { block, rowsOnPage } = blockFor(page, undefined, BLOCK_SIZE);
  const { data, error, loading, reload } = useApi(() => dealerApi.orders({ page: block, pageSize: BLOCK_SIZE, status: status || undefined }), [block, status]);
  useDealerOrderRealtime(me.dealer.id, reload);
  const totalPages = data ? pagesFor(data.total) : 1;
  const { go: goPage, listTop } = usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage });

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="text-2xl font-semibold">Orders</h1>
        <label className="text-[13px] flex items-center gap-2">
          <span className="text-steel-500">Status</span>
          <select value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})} className="h-10 sm:h-9 px-2.5 border border-line rounded-md bg-white text-[13px]">
            <option value="">All</option>
            <option value="pending_sync">Received</option>
            <option value="quotation">Awaiting confirmation</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
      </div>
      {/* First load gets the full skeleton; a refetch (status/page change) keeps the existing
          rows visible with a lightweight dimmed state instead of blanking the page. */}
      {loading && !data && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.rows.length === 0 && !loading && <EmptyState title="No orders found" action={<Link to="/catalog" className={btnPrimary}>Start an order</Link>}>{status ? "No orders with that status." : "Orders you place will appear here."}</EmptyState>}
      {data && data.rows.length > 0 && (
        <>
          {listTop}
          <Pager className="mb-3" page={page} totalPages={totalPages} onPage={goPage} summary={`${data.total} orders · page ${page} of ${totalPages}`} />
          <div className={`card-surface rounded-lg overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
            <table className="w-full text-[13.5px] max-sm:block">
              <thead className="max-sm:hidden text-left text-[12px] uppercase tracking-wide text-steel-500 border-b border-line">
                <tr><th className="p-4 font-medium">Order</th><th className="p-4 font-medium">Placed</th><th className="p-4 font-medium">Status</th><th className="p-4 font-medium text-right">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-line max-sm:block">
                {rowsOnPage(data.rows).map((o) => (
                  <tr key={o.id} className="hover:bg-steel-50/60 max-sm:relative max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:p-4">
                    <td className="p-4 max-sm:p-0"><Link to={`/orders/${o.id}`} className="font-semibold underline max-sm:after:absolute max-sm:after:inset-0">{o.orderNumber}</Link>{o.poReference && <div className="text-[12px] text-steel-500 break-words">PO {o.poReference}</div>}</td>
                    <td className="p-4 text-steel-700 max-sm:order-3 max-sm:p-0 max-sm:text-[12.5px]">{formatDateTime(o.createdAt)}</td>
                    <td className="p-4 max-sm:order-4 max-sm:p-0 max-sm:text-right max-sm:whitespace-nowrap"><div className="flex flex-col items-start gap-1 max-sm:items-end"><OrderStatusBadge status={o.status} rejected={!!o.rejectionReason} /><PaymentPill order={o} /></div></td>
                    <td className="p-4 text-right price font-semibold max-sm:order-2 max-sm:self-start max-sm:p-0">{money(o.totalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager className="mt-4" page={page} totalPages={totalPages} onPage={goPage} summary={`${data.total} orders · page ${page} of ${totalPages}`} />
        </>
      )}
    </div>
  );
}

export function OrderDetail() {
  const { id = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { me, setCartLines } = useMe();
  const justPlaced = (location.state as { placed?: boolean; synced?: boolean } | null)?.placed === true;
  const { data, error, loading, reload } = useOrderDetail(id, () => dealerApi.order(id, false), () => dealerApi.order(id));
  useDealerOrderRealtime(me.dealer.id, reload);
  const [reordering, setReordering] = useState(false);
  const [reorderMsg, setReorderMsg] = useState<string | null>(null);
  /** Said under "Payment received" when the payment turned out to be a second one for an order that was already paid. */
  const [payNote, setPayNote] = useState<string | null>(null);

  const reorder = async () => {
    setReordering(true);
    setReorderMsg(null);
    try {
      const res = await dealerApi.reorder(id);
      const cart = await dealerApi.cart();
      setCartLines(cart.quote.lines.length);
      if (res.skipped.length === 0) navigate("/cart");
      else setReorderMsg(`Added ${res.added.length} item(s). Skipped: ${res.skipped.map((s) => `${s.name} (${s.reason})`).join("; ")}`);
    } catch (err) {
      setReorderMsg(err instanceof ApiError ? err.message : "Couldn't reorder");
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="max-w-4xl">
      <Link to="/orders" className="inline-flex items-center gap-1 text-[13px] text-steel-700 hover:underline mb-4 max-sm:mb-1 max-sm:min-h-10"><ArrowLeft className="w-4 h-4" aria-hidden /> All orders</Link>
      {loading && <PageLoading />}
      {error && (error.code === "NOT_FOUND" ? <EmptyState title="Order not found" action={<Link to="/orders" className={btnPrimary}>Back to orders</Link>}>This order doesn't exist or isn't on your account.</EmptyState> : <ErrorState error={error} onRetry={reload} />)}
      {data && (
        <>
          {justPlaced && (
            <div role="status" className="mb-5 border border-emerald-300 bg-emerald-50 rounded-lg p-4 flex gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden />
              <div className="text-[13.5px]"><strong>Order {data.order.orderNumber} received.</strong> Our team will confirm it shortly{data.order.syncPending ? " — it's safely recorded and is still being passed to our order system; no action is needed from you." : "."}</div>
            </div>
          )}
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <h1 className="text-2xl font-semibold">{data.order.orderNumber}</h1>
              <p className="text-[13px] text-steel-500">Placed {formatDateTime(data.order.createdAt)}{data.order.poReference ? ` · PO ${data.order.poReference}` : ""}</p>
            </div>
            <div className="flex items-center gap-3">
              <OrderStatusBadge status={data.order.status} rejected={!!data.order.rejectionReason} />
              <button type="button" className={btnOutline} onClick={reorder} disabled={reordering}>{reordering ? <Spinner /> : <RotateCcw className="w-4 h-4" aria-hidden />} Reorder</button>
            </div>
          </div>
          {reorderMsg && <p role="status" className="mb-4 text-[13px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">{reorderMsg} <Link to="/cart" className="underline font-semibold">View cart</Link></p>}
          {data.order.syncPending && !justPlaced && <p className="mb-4 text-[13px] inline-flex items-center gap-2 text-amber-800"><Clock className="w-4 h-4" aria-hidden /> Received — being passed to our order system.</p>}
          {data.order.status === "cancelled" && data.order.rejectionReason && (
            <div role="status" className="mb-5 border border-line rounded-lg p-4 text-[13.5px]">
              <p className="font-semibold">This order couldn't be processed</p>
              <p className="mt-1 text-steel-700">{data.order.rejectionReason}</p>
            </div>
          )}

          <div className="card-surface rounded-lg overflow-x-auto mb-5">
            <table className="w-full text-[13.5px] max-sm:block">
              <thead className="max-sm:hidden text-left text-[12px] uppercase tracking-wide text-steel-500 border-b border-line">
                <tr><th className="p-4 font-medium">Product</th><th className="p-4 font-medium text-right">Qty</th><th className="p-4 font-medium text-right">Unit price</th><th className="p-4 font-medium text-right">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-line max-sm:block">
                {data.items.map((i) => (
                  <tr key={i.variantId} className="max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:items-baseline max-sm:gap-x-3 max-sm:gap-y-2 max-sm:p-4">
                    <td className="p-4 max-sm:col-span-3 max-sm:p-0 max-sm:break-words"><OrderItemImages name={i.name} imageUrl={i.imageUrl} media={i.media}>{i.name}{i.sku && <span className="block text-[12px] text-steel-500">SKU {i.sku}</span>}</OrderItemImages></td>
                    <td className="p-4 text-right tabular-nums max-sm:p-0"><span className="text-steel-500 sm:hidden">Qty </span>{i.quantity}</td>
                    <td className="p-4 text-right price max-sm:p-0 max-sm:text-left max-sm:text-[12.5px]">{money(i.unitPricePaise)}<span className="font-sans text-steel-500 sm:hidden"> each</span></td>
                    <td className="p-4 text-right price font-semibold max-sm:p-0">{money(i.totalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <section className="card-surface rounded-lg p-5 text-[13.5px]">
              <h2 className="font-semibold mb-2">Delivery address</h2>
              <p className="text-steel-700">{[data.order.shippingAddress.name, data.order.shippingAddress.phone].filter(Boolean).join(" · ")}<br />{[data.order.shippingAddress.line1, data.order.shippingAddress.line2].filter(Boolean).join(", ")}<br />{[data.order.shippingAddress.city, data.order.shippingAddress.state, data.order.shippingAddress.pincode].filter(Boolean).join(", ")}</p>
              {data.order.notes && <p className="mt-3 text-steel-500">Notes: {data.order.notes}</p>}
            </section>
            <section className="card-surface rounded-lg p-5 text-[13.5px] space-y-2">
              <div className="flex justify-between"><span className="text-steel-500">Subtotal</span><span className="price">{money(data.order.subtotalPaise)}</span></div>
              <div className="flex justify-between"><span className="text-steel-500">Tax</span><span className="price">{money(data.order.taxPaise)}</span></div>
              <div className="flex justify-between"><span className="text-steel-500">Shipping</span><span>{data.order.shippingPaise ? money(data.order.shippingPaise) : "As agreed"}</span></div>
              <div className="flex justify-between border-t border-line pt-2 font-semibold text-[15px]"><span>Total</span><span className="price">{money(data.order.totalPaise)}</span></div>
            </section>
          </div>

          {data.order.status !== "cancelled" && (
            <section className="card-surface rounded-lg p-5 text-[13.5px] mt-5">
              <h2 className="font-semibold mb-3">Tracking</h2>
              <div className="mb-3"><OrderStages milestone={data.milestone} locked={!!data.order.paymentLocked} /></div>
              {data.order.paymentLocked && <PaymentDue order={data.order} refresh={reload} onPaid={(duplicate) => { setPayNote(duplicate ? "This order was already paid, so this payment is a second one. Delite has been told and will refund it." : null); reload(); }} />}
              {(data.order.payment || data.order.paymentReceivedAt) && <PaidNote order={data.order} extra={payNote} />}
              {data.order.tracking && (
                <div className="text-steel-700 space-y-1 mb-2">
                  {data.order.tracking.carrier && <p>Carrier: {data.order.tracking.carrier}</p>}
                  {data.order.tracking.ref && <p>Tracking: {data.order.tracking.url ? <a href={data.order.tracking.url} target="_blank" rel="noreferrer" className="break-all underline">{data.order.tracking.ref}</a> : data.order.tracking.ref}</p>}
                  {data.order.tracking.eta && <p>Estimated delivery: {data.order.tracking.eta}</p>}
                  {data.order.tracking.note && <p className="text-steel-500">{data.order.tracking.note}</p>}
                </div>
              )}
              {data.deliveries.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11.5px] uppercase tracking-wide text-steel-500">{data.deliveries.length > 1 ? "Shipments" : "From our order system"}</p>
                  {data.deliveries.map((dv, i) => (
                    <p key={i} className="text-steel-500 capitalize break-words">
                      {data.deliveries.length > 1 ? `Shipment ${i + 1}: ` : ""}{dv.state.replace(/_/g, " ")}
                      {dv.doneAt && ` · ${formatDateTime(dv.doneAt)}`}
                      {dv.trackingRef && <> · {dv.trackingUrl ? <a href={dv.trackingUrl} target="_blank" rel="noreferrer" className="underline">{dv.trackingRef}</a> : dv.trackingRef}</>}
                    </p>
                  ))}
                </div>
              )}
            </section>
          )}

          {data.timeline.length > 0 && (
            <section className="card-surface rounded-lg p-5 text-[13.5px] mt-5">
              <h2 className="font-semibold mb-3">Order timeline</h2>
              <OrderTimeline items={data.timeline} dotClass="bg-[var(--dealer-accent)]">
                {(t) => (
                  <>
                    <span className="text-steel-700 capitalize">{t.event.replace(/^order\./, "").replace(/_/g, " ")}</span>
                    <span className="text-steel-500"> · {formatDateTime(t.at)}</span>
                  </>
                )}
              </OrderTimeline>
            </section>
          )}
        </>
      )}
    </div>
  );
}

type PayPhase = "idle" | "starting" | "paying" | "confirming" | "waiting";
/** After a payment the page cannot confirm, how often (and how many times) it asks whether the order has been unlocked meanwhile. */
const WAIT_EVERY_MS = 5000;
const WAIT_TRIES = 12;

/** The order waits for its payment. "Make payment" opens Razorpay's window for the order's total; the order unlocks the moment
 * the server has checked the payment (or Razorpay's own message about it has arrived). */
export function PaymentDue({ order, refresh, onPaid }: { order: Pick<OrderSummary, "id" | "totalPaise">; refresh: () => void; onPaid: (duplicate: boolean) => void }) {
  const [phase, setPhase] = useState<PayPhase>("idle");
  const [note, setNote] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const preview = isDealerPreview();
  const busy = phase === "starting" || phase === "paying" || phase === "confirming";

  // The money left the account but this page didn't hear back: Razorpay tells our server by itself, so keep looking for a minute.
  useEffect(() => {
    if (phase !== "waiting") return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      refresh();
      if (tries >= WAIT_TRIES) clearInterval(timer);
    }, WAIT_EVERY_MS);
    return () => clearInterval(timer);
  }, [phase, refresh]);

  const pay = async () => {
    setNote(null);
    setPhase("starting");
    let start;
    try {
      start = await dealerApi.payStart(order.id);
    } catch (err) {
      setPhase("idle");
      setNote({ tone: "error", text: err instanceof ApiError ? err.message : "We couldn't start the payment. Please try again." });
      return;
    }
    setPhase("paying");
    const result = await openRazorpayCheckout(start, { onFailed: (reason) => setNote({ tone: "error", text: `${reason ? `${reason}. ` : ""}That payment didn't go through. You can try again here.` }) });
    if (result.status === "unavailable") {
      setPhase("idle");
      setNote({ tone: "error", text: "The payment window couldn't open. Check your connection (or any ad blocker) and try again, or contact Delite to pay." });
      return;
    }
    if (result.status === "cancelled") {
      setPhase("idle");
      setNote((n) => (n?.tone === "error" ? n : { tone: "info", text: "Payment cancelled. Nothing was charged." }));
      return;
    }
    setPhase("confirming");
    try {
      const res = await dealerApi.payConfirm(order.id, { razorpayOrderId: result.razorpayOrderId, razorpayPaymentId: result.razorpayPaymentId, razorpaySignature: result.razorpaySignature });
      setPhase("idle");
      onPaid(res.duplicate);
    } catch {
      // Razorpay took the money, but we couldn't confirm it from here (connection dropped, or the answer was lost). Its message to
      // our server still unlocks the order, so this is waiting, not failing.
      setPhase("waiting");
      setNote({ tone: "info", text: "Your payment went through. We're confirming it now. This page updates by itself in a moment. Please don't pay again." });
    }
  };

  const label = phase === "starting" ? "Opening payment…" : phase === "paying" ? "Waiting for payment…" : phase === "confirming" ? "Confirming payment…" : phase === "waiting" ? "Confirming payment…" : `Make payment · ${money(order.totalPaise)}`;
  return (
    <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Lock className="h-4 w-4 shrink-0 text-amber-800" aria-hidden />
        <p className="min-w-[180px] flex-1 text-amber-900"><strong className="block">Payment is not done yet</strong>The next steps open after payment.</p>
        <button type="button" className={`${btnPrimary} max-sm:w-full max-sm:px-3`} disabled={busy || phase === "waiting" || preview} onClick={pay}>{busy || phase === "waiting" ? <Spinner /> : <CreditCard className="h-4 w-4" aria-hidden />} {label}</button>
      </div>
      <p className="mt-2 text-[12.5px] text-amber-900/80">Pay securely with UPI, a card or net banking through Razorpay. To pay by bank transfer instead, please contact Delite.</p>
      {preview && <p className="mt-2 text-[12.5px] text-amber-900">This is a preview, so payments are switched off here.</p>}
      {note && <p role={note.tone === "error" ? "alert" : "status"} className={`mt-2 text-[13px] ${note.tone === "error" ? "font-semibold text-red-800" : "text-amber-900"}`}>{note.text}</p>}
    </div>
  );
}

/** Once paid: how much, how, when. Shown to the dealer in place of the payment box. */
function PaidNote({ order, extra }: { order: OrderSummary; extra: string | null }) {
  const p = order.payment;
  const when = p?.receivedAt ?? order.paymentReceivedAt;
  const how = p ? (p.method === "razorpay" ? "Paid online with Razorpay" : "Received by Delite") : null;
  return (
    <div role="status" className="mb-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-emerald-900">
      <p className="inline-flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" aria-hidden /> Payment received · {money(p?.amountPaise ?? order.totalPaise)}</p>
      <p className="mt-0.5 text-[12.5px]">{[how, when ? formatDateTime(when) : null].filter(Boolean).join(" · ")}</p>
      {p?.reference && <p className="mt-0.5 break-all text-[12px] text-emerald-800/80">Payment ID {p.reference}</p>}
      {extra && <p role="alert" className="mt-1.5 text-[12.5px] font-semibold text-amber-900">{extra}</p>}
    </div>
  );
}
