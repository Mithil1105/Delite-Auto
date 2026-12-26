import { useEffect, useState } from "react";
import { Pager } from "../../../components/ui/Pager";
import { SelectMenu, type SelectOption } from "../../../components/ui/SelectMenu";
import { btnOutline, EmptyState, ErrorState, formatDateTime, inputClass, labelClass, PageLoading, ProductThumb, useApi } from "../../../dealer/ui";
import { describeActivity } from "./activityText";
import { adminDealers, type DealerListRow, type ProductHistoryEntry } from "./adminDealerApi";

type Kind = "history" | "activity";
const HISTORY: SelectOption[] = [
  { value: "decisions", label: "All decisions" },
  { value: "product.approved", label: "Approved" },
  { value: "product.changes_requested", label: "Sent back for changes" },
  { value: "product.rejected", label: "Rejected" },
  { value: "product.archived", label: "Archived" },
  { value: "product.unarchived", label: "Unarchived" },
  { value: "product.shown", label: "Shown on website" },
  { value: "product.hidden", label: "Hidden from website" },
  { value: "product.kept", label: "Removal refused" },
];
const ACTIVITY: SelectOption[] = [
  { value: "admin", label: "Admin" },
  { value: "dealer", label: "Dealers" },
  { value: "all", label: "Everyone" },
];

const GREEN = "bg-emerald-100 text-emerald-800";
const RED = "bg-sale/10 text-sale";
const AMBER = "bg-amber-100 text-amber-800";
const GREY = "bg-steel-100 text-steel-700";
const EVENTS: Record<string, [label: string, badge: string]> = {
  "product.approved": ["Approved", GREEN],
  "product.changes_requested": ["Sent back", AMBER],
  "product.rejected": ["Rejected", RED],
  "product.archived": ["Archived", GREY],
  "product.unarchived": ["Unarchived", GREEN],
  "product.shown": ["Shown on website", GREEN],
  "product.hidden": ["Hidden from website", GREY],
  "product.kept": ["Removal refused", AMBER],
  "product.odoo_refused": ["Odoo refused", RED],
  "product.submitted": ["Sent by dealer", GREY],
  "product.updated": ["Edited by dealer", GREY],
  "product.deleted": ["Deleted by dealer", RED],
  "product.removal_asked": ["Removal asked", AMBER],
  "product.removal_cancelled": ["Removal cancelled", GREY],
};

const who = (r: ProductHistoryEntry) => r.actorName ?? (r.actorType === "admin" ? "Admin" : "Dealer");
/** What was typed or set at that moment. The first line is always the product name, shown separately. */
const detailsOf = (r: ProductHistoryEntry) => describeActivity(r).details.slice(1).filter((d): d is string => typeof d === "string");
const valueOf = (r: ProductHistoryEntry) => (r.newValue ?? {}) as { name?: string; number?: string };

function Badge({ event }: { event: string }) {
  const [label, badge] = EVENTS[event] ?? [event, GREY];
  return <span className={`inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${badge}`}>{label}</span>;
}

/**
 * Newest first. "history" has one line per product, its latest decision (View shows the rest); "activity" is a plain log of who did what, also
 * what Odoo refused. `version` changes when something was just done. `dealer` limits it to one dealer.
 */
export function ProductHistory({ kind, version, dealer, onView }: { kind: Kind; version: number; dealer?: string; onView: (entry: ProductHistoryEntry) => void }) {
  const options = kind === "history" ? HISTORY : ACTIVITY;
  const [show, setShow] = useState(options[0].value);
  const [chosenDealer, setDealerId] = useState("");
  const dealerId = dealer ?? chosenDealer;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [words, setWords] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => {
      setWords(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);
  /** A changed filter always starts at the first page. */
  const pick = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  const dealers = useApi(() => (dealer ? Promise.resolve({ rows: [] as DealerListRow[] }) : adminDealers.list({ pageSize: 100, sortBy: "name", sortDir: "asc" })), [dealer]);
  // Whole days in the admin's own time zone, both ends included.
  const { data, error, loading, reload } = useApi(
    () => adminDealers.productHistory({ show, perProduct: kind === "history", dealerId: dealerId || undefined, search: words || undefined, from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined, page }),
    [show, dealerId, words, from, to, page, version]
  );
  const filtered = show !== options[0].value || !!(chosenDealer || from || to || search);
  const reset = () => {
    setShow(options[0].value);
    setDealerId("");
    setFrom("");
    setTo("");
    setSearch("");
    setPage(1);
  };

  return (
    <div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto]">
        <div><label htmlFor="ph-show" className={labelClass}>{kind === "history" ? "Decision" : "Who"}</label><SelectMenu id="ph-show" label={kind === "history" ? "Decision" : "Who"} value={show} onChange={pick(setShow)} options={options} /></div>
        {!dealer && <div><label htmlFor="ph-dealer" className={labelClass}>Dealer</label><SelectMenu id="ph-dealer" label="Dealer" value={dealerId} onChange={pick(setDealerId)} options={[{ value: "", label: "All dealers", always: true }, ...(dealers.data?.rows ?? []).map((d) => ({ value: d.id, label: d.displayName }))]} /></div>}
        <div><label htmlFor="ph-from" className={labelClass}>From</label><input id="ph-from" type="date" value={from} max={to || undefined} onChange={(e) => pick(setFrom)(e.target.value)} className={inputClass} /></div>
        <div><label htmlFor="ph-to" className={labelClass}>To</label><input id="ph-to" type="date" value={to} min={from || undefined} onChange={(e) => pick(setTo)(e.target.value)} className={inputClass} /></div>
        <div className="flex gap-3 sm:col-span-2 lg:col-span-4">
          <label htmlFor="ph-search" className="sr-only">Search</label>
          <input id="ph-search" type="search" value={search} maxLength={80} onChange={(e) => setSearch(e.target.value)} placeholder="Product name or number, e.g. PRD-00001" className={`${inputClass} flex-1 min-w-0`} />
          {filtered && <button type="button" className={btnOutline} onClick={reset}>Reset</button>}
        </div>
      </div>
      {loading && !data && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && !error && data.rows.length === 0 && <EmptyState title={filtered ? "Nothing matches these filters" : kind === "history" ? "No decisions yet" : "No activity yet"}>{filtered ? "Try another filter or press Reset." : kind === "history" ? "Products you approve, reject or archive will be listed here." : "Everything done with dealers' products will be listed here."}</EmptyState>}
      {data && !error && data.rows.length > 0 && (
        <>
          <p className="mb-2 text-[12.5px] text-steel-500">{data.total} {kind === "history" ? (data.total === 1 ? "product" : "products") : data.total === 1 ? "entry" : "entries"}</p>
          {kind === "activity" ? (
            <div className="rounded-lg border border-line bg-white" aria-busy={loading}>
              <table className="w-full text-[12.5px]">
                <thead className="border-b border-line text-left text-[11.5px] uppercase tracking-wide text-steel-500"><tr><th className="p-3 font-medium">When</th><th className="p-3 font-medium">Who</th><th className="p-3 font-medium">What happened</th></tr></thead>
                <tbody className="divide-y divide-line align-top">
                  {data.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="p-3 sm:whitespace-nowrap">{formatDateTime(r.at)}</td>
                      <td className="p-3 break-words sm:min-w-[130px]"><p className="font-semibold">{who(r)}</p><p className="text-[11.5px] text-steel-500">{r.actorType === "admin" ? "Admin" : "Dealer"}</p></td>
                      <td className="w-full p-3">
                        <div className="flex flex-wrap items-start gap-3">
                          <ProductThumb url={r.product?.photos[0]?.url ?? null} name={valueOf(r).name ?? "Product"} className="w-14 h-14 shrink-0" />
                          <div className="min-w-0 flex-1 basis-[120px] space-y-1">
                            <p className="font-medium text-steel-700">{describeActivity(r).title}</p>
                            <p className="break-words">{valueOf(r).name}</p>
                            {detailsOf(r).map((d) => <p key={d} className="whitespace-pre-line break-words text-steel-500">{d}</p>)}
                            <p className="text-steel-500">{r.product?.number ?? valueOf(r).number}{dealer ? "" : ` · ${r.dealerName}`}</p>
                          </div>
                          <button type="button" className={btnOutline} onClick={() => onView(r)}>View</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-white text-[13px]" aria-busy={loading}>
            {data.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-3 p-4">
                <ProductThumb url={r.product?.photos[0]?.url ?? null} name={valueOf(r).name ?? "Product"} className="w-14 h-14" />
                <div className="min-w-0 flex-1 basis-[200px] space-y-1">
                  <p className="flex flex-wrap items-center gap-2"><Badge event={r.event} /><span className="font-semibold text-[14px] break-words min-w-0">{valueOf(r).name}</span></p>
                  <p className="text-[12px] text-steel-500">{r.product?.number ?? valueOf(r).number}{dealer ? "" : ` · ${r.dealerName}`}</p>
                  {detailsOf(r).map((d) => <p key={d} className="whitespace-pre-line break-words">{d}</p>)}
                  <p className="text-[12px] text-steel-500">By <strong className="text-steel-700">{who(r)}</strong> on {formatDateTime(r.at)}</p>
                  {!filtered && (r.changes ?? 1) > 1 && <p className="text-[12px] text-steel-500">{r.changes} changes in total. Press View to see all.</p>}
                </div>
                <button type="button" className={btnOutline} onClick={() => onView(r)}>View</button>
              </li>
            ))}
          </ul>
          )}
          {data.total > data.pageSize && <Pager className="mt-4" page={page} totalPages={Math.ceil(data.total / data.pageSize)} onPage={setPage} summary={`Page ${page} of ${Math.ceil(data.total / data.pageSize)}`} />}
        </>
      )}
    </div>
  );
}

/** Everything that ever happened to one product, dealer and admin together. */
export function ProductTimeline({ requestId, version }: { requestId: string; version: number }) {
  const { data, error, reload } = useApi(() => adminDealers.productHistory({ show: "all", requestId, pageSize: 100 }), [requestId, version]);
  return (
    <section>
      <h3 className="font-display uppercase text-[13px] mb-3">Timeline</h3>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && !error && <PageLoading />}
      <ol className="space-y-4 border-l-2 border-line pl-4 text-[13px]">
        {data?.rows.map((r) => (
          <li key={r.id} className="space-y-1">
            <p className="flex flex-wrap items-center gap-2"><Badge event={r.event} /><span className="text-[12px] text-steel-500">{formatDateTime(r.at)} by {who(r)}</span></p>
            {detailsOf(r).map((d) => <p key={d} className="whitespace-pre-line break-words">{d}</p>)}
          </li>
        ))}
      </ol>
    </section>
  );
}
