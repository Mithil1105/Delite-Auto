import { filterWords } from "../../../lib/search";
import { readPrivate, writePrivate } from "../../../lib/sessionReadCache";
import { STALE_LIST, useLatest, useListLoad } from "../../hooks/useListLoad";
import { useDebounced } from "../../../hooks/useDebounced";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, LIST_PAGE_SIZE as PAGE_SIZE, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../../lib/supabaseClient";
import { formatINR } from "../../../lib/format";
import { useLang } from "../../../i18n/LanguageContext";
import { useBinDelete } from "../../components/BinDelete";
import { btnOutline } from "../../../dealer/ui";
import { Loader } from "../../../components/ui/Loader";
import { phoneFilters } from "../../components/phone";

/** Rows asked for at once. */
const BLOCK_SIZE = 100;

interface OrderRow {
  id: string;
  user_id: string;
  odoo_sale_order_id: number | null;
  odoo_order_name: string | null;
  status: string;
  subtotal: number;
  shipping_name: string;
  created_at: string;
  payment_method: "online" | "cod";
  payment_status: string;
}


/** Payment and fulfilment are different concepts — never conflated (spec #47). */
function PaymentBadge({ method, status }: { method: "online" | "cod"; status: string }) {
  if (method === "cod") return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-steel-100 text-steel-600">COD · {status}</span>;
  const color = status === "paid" ? "bg-emerald-100 text-emerald-700" : status === "failed" ? "bg-sale/10 text-sale" : status === "refunded" ? "bg-amber-100 text-amber-700" : "bg-steel-100 text-steel-600";
  return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize ${color}`}>{status}</span>;
}

/** Now supports search/filters/server pagination (spec #23) — row click opens Order Detail
 * (spec #24). "Open in Odoo" stays inline since it's a one-click external action, not detail. */
export default function AdminOrders() {
  const { t } = useLang();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [typed, setSearch] = useState("");
  const search = useDebounced(typed);
  const { busy, begin } = useListLoad();
  const [paymentMethod, setPaymentMethod] = useState<"all" | "online" | "cod">("all");
  const [paymentStatus, setPaymentStatus] = useState<"all" | "created" | "pending" | "authorized" | "paid" | "failed" | "refunded">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "amount_desc" | "amount_asc">("newest");

  const { block, rowsOnPage } = blockFor(page + 1, PAGE_SIZE, BLOCK_SIZE);
  const load = async (quiet = false) => {
    if (!supabase) return;
    // Show what this screen last held for these filters at once; the request below refreshes it.
    const cacheKey = `admin:orders:${JSON.stringify([block, paymentMethod, paymentStatus, dateFrom, dateTo, search, sort])}`;
    const hit = readPrivate<{ orders: OrderRow[]; total: number }>(cacheKey);
    if (hit) {
      setOrders(hit.orders);
      setTotal(hit.total);
    }
    const isLatest = begin(!!hit, quiet);
    const orderColumn = sort === "amount_desc" || sort === "amount_asc" ? "subtotal" : "created_at";
    const ascending = sort === "oldest" || sort === "amount_asc";
    let query = supabase
      .from("admin_orders") // orders without the ones in the recycle bin
      .select("id, user_id, odoo_sale_order_id, odoo_order_name, status, subtotal, shipping_name, created_at, payment_method, payment_status", { count: "exact" })
      .order(orderColumn, { ascending })
      .range((block - 1) * BLOCK_SIZE, block * BLOCK_SIZE - 1);
    if (paymentMethod !== "all") query = query.eq("payment_method", paymentMethod);
    if (paymentStatus !== "all") query = query.eq("payment_status", paymentStatus);
    if (dateFrom) query = query.gte("created_at", new Date(dateFrom).toISOString());
    if (dateTo) query = query.lte("created_at", new Date(`${dateTo}T23:59:59`).toISOString());
    for (const word of filterWords(search)) query = query.or(`shipping_name.ilike.%${word}%,odoo_order_name.ilike.%${word}%`);
    const { data, count } = await query;
    if (!isLatest()) return;
    setOrders((data as OrderRow[] | null) ?? []);
    setTotal(count ?? 0);
    writePrivate(cacheKey, { orders: (data as OrderRow[] | null) ?? [], total: count ?? 0 });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block, paymentMethod, paymentStatus, dateFrom, dateTo, search, sort]);

  const latestLoad = useLatest(load);
  // The only row of its page: show the page before it.
  const bin = useBinDelete("order", () => {
    if (shown.length === 1 && page > 0) setPage(page - 1);
    void latestLoad.current(true);
  });
  const shown = rowsOnPage(bin.keep(orders ?? [], (o) => o.id));
  const { go, listTop } = usePaging({ page: page + 1, totalPages: total > 0 ? pagesFor(total) : null, setPage: (n) => setPage(n - 1) });

  useEffect(() => setPage(0), [paymentMethod, paymentStatus, dateFrom, dateTo, search, sort]);

  const openInOdoo = async (order: OrderRow, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!supabase || !order.odoo_sale_order_id) return;
    setOpeningId(order.id);
    const { data, error } = await supabase.functions.invoke<{ url?: string }>("admin-odoo-link", {
      body: { model: "sale.order", id: order.odoo_sale_order_id },
    });
    setOpeningId(null);
    if (error || !data?.url) return;
    window.open(data.url, "_blank", "noopener,noreferrer");
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="p-4 sm:p-6 lg:p-10">
      <h2 className="font-display uppercase text-[13.5px] mb-4">{t("admin.ordersTab")}</h2>

      <div className={`flex flex-wrap gap-3 max-sm:gap-2 mb-4 ${phoneFilters}`}>
        <input value={typed} onChange={(e) => setSearch(e.target.value)} placeholder="Search order / customer" className="h-9 px-2.5 border border-line text-[12.5px] sm:min-w-[220px] max-sm:col-span-2" />
        <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className="h-9 px-2.5 border border-line text-[12.5px]">
          <option value="all">All methods</option>
          <option value="online">Online</option>
          <option value="cod">COD</option>
        </select>
        <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)} className="h-9 px-2.5 border border-line text-[12.5px]">
          <option value="all">All payment statuses</option>
          <option value="created">Created</option>
          <option value="pending">Pending</option>
          <option value="authorized">Authorized</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>
        <label className="contents text-[11px] text-steel-500 max-sm:block"><span className="sm:hidden">From</span><input type="date" aria-label="From date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-9 px-2.5 border border-line text-[12.5px] max-sm:w-full" /></label>
        <label className="contents text-[11px] text-steel-500 max-sm:block"><span className="sm:hidden">To</span><input type="date" aria-label="To date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-9 px-2.5 border border-line text-[12.5px] max-sm:w-full" /></label>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort" className="max-sm:col-span-2 h-9 px-2.5 border border-line text-[12.5px]">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="amount_desc">Total high → low</option>
          <option value="amount_asc">Total low → high</option>
        </select>
      </div>
      {bin.notice}
      {listTop}
      <Pager className="mb-3" page={page + 1} totalPages={totalPages} onPage={go} summary={`${total} orders · page ${page + 1} of ${totalPages}`} />

      {(orders === null || (busy && orders.length === 0)) && <Loader label={t("account.loadingOrders")} />}
      {orders !== null && !busy && orders.length === 0 && <p className="text-[13.5px] text-steel-500">{t("admin.noOrders")}</p>}

      {orders !== null && orders.length > 0 && (
        <div className={`flex flex-col divide-y divide-line border-y border-line transition-opacity duration-150 ${busy ? STALE_LIST : ""}`} aria-busy={busy}>
          {shown.map((o) => (
            <div key={o.id} onClick={() => navigate(`/admin/orders/${o.id}`)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4 text-[13.5px] cursor-pointer hover:bg-steel-50/50">
              <div>
                <div className="font-semibold flex flex-wrap items-center gap-2">
                  {o.odoo_order_name ?? o.id.slice(0, 8)}
                  <PaymentBadge method={o.payment_method} status={o.payment_status} />
                </div>
                <div className="text-steel-500 text-[12px]">
                  {o.shipping_name} · {new Date(o.created_at).toLocaleString()} · order: {o.status}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 max-sm:w-full">
                <span className="font-semibold price max-sm:mr-auto">{formatINR(o.subtotal)}</span>
                {o.odoo_sale_order_id && (
                  <button
                    type="button"
                    disabled={openingId === o.id}
                    onClick={(e) => openInOdoo(o, e)}
                    className={`${btnOutline} !h-9 !px-3 max-lg:!h-10`}
                  >
                    {t("admin.openInOdoo")}
                  </button>
                )}
                {bin.button(o.id, o.odoo_order_name ?? o.id.slice(0, 8))}
              </div>
            </div>
          ))}
        </div>
      )}

      <Pager className="mt-4" page={page + 1} totalPages={totalPages} onPage={go} summary={`${total} orders · page ${page + 1} of ${totalPages}`} />
    </div>
  );
}
