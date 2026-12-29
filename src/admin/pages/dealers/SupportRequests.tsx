import { useState } from "react";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { Link } from "react-router-dom";
import { SUPPORT_STATUSES } from "../../../../supabase/functions/_shared/dealer/types";
import { useAdminPendingOrdersRealtime } from "../../../dealer/lib/realtime";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_PRIORITY, SUPPORT_STATUS, type SupportStatus } from "../../../dealer/lib/support";
import { ApiError } from "../../../dealer/lib/transport";
import { btnPrimary, EmptyState, ErrorState, formatDateTime, inputClass, labelClass, PageLoading, Spinner, staleList, useWarm, useApi } from "../../../dealer/ui";
import { adminDealers, type AdminSupportRequest } from "./adminDealerApi";
import { adminInput, ADMIN_ACCENT_STYLE } from "./dealerAdminUi";

/** Rows asked for at once. */
const BLOCK_SIZE = 100;
const pill = "inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap";

/** Every dealer's support requests, most urgent first. */
export function SupportRequests() {
  const [status, setStatus] = useState("unresolved");
  const [page, setPage] = useState(1);
  const { block, rowsOnPage } = blockFor(page, undefined, BLOCK_SIZE);
  const load = (wanted: string) => () => adminDealers.supportRequests({ status: wanted || undefined, page: block, pageSize: BLOCK_SIZE });
  const { data, error, loading, reload, refresh } = useApi(load(status), [status, block]);
  useWarm(!!data, [...SUPPORT_STATUSES, ""].map(load));
  useAdminPendingOrdersRealtime(true, refresh);
  const totalPages = data ? pagesFor(data.total) : 1;
  const { go, listTop } = usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage });

  return (
    <div className="p-4 sm:p-6 lg:p-10 max-w-5xl" style={ADMIN_ACCENT_STYLE}>
      <h2 className="font-display uppercase text-[15px] mb-1">Support requests</h2>
      <p className="text-[12.5px] text-steel-500 mb-5">Problems raised from the dealer portal. Your reply and status are shown to the dealer.</p>
      <label className="sr-only" htmlFor="sup-status">Show</label>
      <select id="sup-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={`${adminInput} mb-4`}>
        <option value="unresolved">Needs attention</option>
        {SUPPORT_STATUSES.map((s) => <option key={s} value={s}>{SUPPORT_STATUS[s].label}</option>)}
        <option value="">All requests</option>
      </select>
      {loading && !data?.rows.length && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && !error && !loading && data.rows.length === 0 && <EmptyState title="No requests">Nothing to show for this filter.</EmptyState>}
      {listTop}
      {data && <Pager className="mb-3" page={page} totalPages={totalPages} onPage={go} summary={`${data.total} requests · page ${page} of ${totalPages}`} />}
      <ul className={`space-y-3 ${staleList(loading)}`} aria-busy={loading}>
        {!error && data && rowsOnPage(data.rows).map((r) => <Card key={r.id} request={r} onSaved={reload} />)}
      </ul>
      {data && <Pager className="mt-4" page={page} totalPages={totalPages} onPage={go} summary={`${data.total} requests · page ${page} of ${totalPages}`} />}
    </div>
  );
}

function Card({ request: r, onSaved }: { request: AdminSupportRequest; onSaved: () => void }) {
  const [status, setStatus] = useState<SupportStatus>(r.status);
  const [reply, setReply] = useState(r.reply ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = status !== r.status || reply.trim() !== (r.reply ?? "");
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await adminDealers.updateSupportRequest(r.id, { status, reply: reply.trim() || null });
      setMsg({ ok: true, text: "Saved" });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="bg-white border border-line rounded-lg p-4 space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${pill} ${SUPPORT_PRIORITY[r.priority].badge}`}>{SUPPORT_PRIORITY[r.priority].label}</span>
        <span className="font-mono text-[12px] text-steel-500">{r.number}</span>
        <span className="font-semibold text-[14px] flex-1 min-w-[200px]">{r.subject}</span>
        <span className={`${pill} ${SUPPORT_STATUS[r.status].badge}`}>{SUPPORT_STATUS[r.status].label}</span>
      </div>
      <p className="text-[12px] text-steel-500">
        <Link to={`/admin/dealers/${r.dealerId}`} className="underline">{r.dealerName}</Link> · {SUPPORT_CATEGORY_LABELS[r.category]}{r.orderNumber ? ` · Order ${r.orderNumber}` : ""} · {r.contact} · {formatDateTime(r.createdAt)}
      </p>
      <p className="whitespace-pre-line">{r.description}</p>
      <div>
        <label className={labelClass} htmlFor={`reply-${r.id}`}>Reply to dealer</label>
        <textarea id={`reply-${r.id}`} rows={2} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} className={`${inputClass} h-auto py-2`} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`status-${r.id}`}>Status</label>
        <select id={`status-${r.id}`} value={status} onChange={(e) => setStatus(e.target.value as SupportStatus)} className={adminInput}>
          {SUPPORT_STATUSES.map((s) => <option key={s} value={s}>{SUPPORT_STATUS[s].label}</option>)}
        </select>
        <button type="button" className={btnPrimary} disabled={!changed || busy} onClick={save}>{busy && <Spinner />} Save</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-emerald-700" : "text-sale"}>{msg.text}</span>}
      </div>
    </li>
  );
}
