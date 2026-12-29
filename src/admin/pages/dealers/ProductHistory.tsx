import { useEffect, useRef, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { SelectMenu, type SelectOption } from "../../../components/ui/SelectMenu";
import { ApiError } from "../../../dealer/lib/transport";
import { btnDanger, btnOutline, EmptyState, ErrorState, formatDate, inputClass, labelClass, PageLoading, ProductThumb, staleList, useWarm, useApi } from "../../../dealer/ui";
import { useHiddenRows } from "../../components/BinDelete";
import { FloatingNotice } from "../../components/FloatingNotice";
import { adminDealers, type DealerListRow, type ProductHistoryEntry } from "./adminDealerApi";

/** Rows asked for at once. Each needs its product and photo links, so not more. */
const BLOCK_SIZE = 50;
const DECISIONS: SelectOption[] = [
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
const GREEN = "bg-emerald-100 text-emerald-800";
const RED = "bg-sale/10 text-sale";
const AMBER = "bg-amber-100 text-amber-800";
const GREY = "bg-steel-100 text-steel-700";
const EVENTS: Record<string, [label: string, badge: string]> = {
  "product.approved": ["Approved", GREEN],
  "product.changes_requested": ["Sent back", AMBER],
  "product.rejected": ["Rejected", RED],
  "product.archived": ["Archived", GREY],
  "product.shown": ["On website", GREEN],
  "product.hidden": ["Hidden", GREY],
  "product.kept": ["Removal refused", AMBER],
};

const who = (r: ProductHistoryEntry) => r.actorName ?? (r.actorType === "admin" ? "Admin" : "Dealer");
export const valueOf = (r: ProductHistoryEntry) => (r.newValue ?? {}) as { name?: string; number?: string; note?: string; dealerAsked?: string; published?: boolean };

function Badge({ event }: { event: string }) {
  const [label, badge] = EVENTS[event] ?? [event, GREY];
  return <span className={`inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${badge}`}>{label}</span>;
}

/** Where the decision left the product. Bringing one back says where it is now, not "Unarchived". */
const outcomeOf = (r: ProductHistoryEntry) => (r.event === "product.unarchived" ? (valueOf(r).published ? "product.shown" : "product.hidden") : r.event);

/** One small column of a row: a heading, a value and a line under it. */
export function Fact({ label, value, sub }: { label: string; value: string; sub?: ReactNode }) {
  return (
    <div className="w-[150px] text-[12.5px]">
      <p className="text-[11.5px] text-steel-500">{label}</p>
      <p className="font-semibold">{value}</p>
      {sub && <p className="break-words text-[12px] text-steel-500">{sub}</p>}
    </div>
  );
}

/** One line per product, its latest decision, newest first. `version` changes when something was just done. `dealer` limits it to one dealer. */
export function ProductHistory({ version, dealer, onView, onDeleted }: { version: number; dealer?: string; onView: (entry: ProductHistoryEntry) => void; onDeleted: (name: string) => void }) {
  const [show, setShow] = useState(DECISIONS[0].value);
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
  const { block, rowsOnPage } = blockFor(page, undefined, BLOCK_SIZE);
  const load = (wanted: string) => () => adminDealers.productHistory({ show: wanted, perProduct: true, dealerId: dealerId || undefined, search: words || undefined, from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined, page: block, pageSize: BLOCK_SIZE });
  // Whole days in the admin's own time zone, both ends included.
  const { data, error, loading, reload, refresh } = useApi(
    load(show),
    [show, dealerId, words, from, to, block]
  );
  // Something changed on this page or in the database: get it again without fading the list.
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    refresh();
  }, [version, refresh]);
  useWarm(!!data, DECISIONS.map((d) => load(d.value)));
  const totalPages = data ? pagesFor(data.total) : 1;
  const { go, listTop } = usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage });
  const filtered = show !== DECISIONS[0].value || !!(chosenDealer || from || to || search);
  const reset = () => {
    setShow(DECISIONS[0].value);
    setDealerId("");
    setFrom("");
    setTo("");
    setSearch("");
    setPage(1);
  };

  const { hide, show: showAgain, keep } = useHiddenRows();
  const rows = data ? rowsOnPage(keep(data.rows, (r) => r.entityId)) : [];
  const [problem, setProblem] = useState<string | null>(null);
  /** Straight to the recycle bin, where it can be restored, so it is not asked twice. */
  const remove = async (r: ProductHistoryEntry) => {
    hide(r.entityId ?? "");
    setProblem(null);
    try {
      await adminDealers.deleteProductHistory(r.entityId ?? "");
      if (rows.length === 1 && page > 1) setPage(page - 1);
      onDeleted(valueOf(r).name ?? "Product");
    } catch (err) {
      showAgain(r.entityId ?? "");
      setProblem(err instanceof ApiError ? err.message : "Couldn't delete this. Please try again");
      refresh();
    }
  };

  return (
    <div>
      <div className="mb-4 grid gap-3 grid-cols-2 [&>*]:min-w-0 lg:grid-cols-[1fr_1fr_auto_auto]">
        <div className="max-sm:col-span-2"><label htmlFor="ph-show" className={labelClass}>Decision</label><SelectMenu id="ph-show" label="Decision" value={show} onChange={pick(setShow)} options={DECISIONS} /></div>
        {!dealer && <div className="max-sm:col-span-2"><label htmlFor="ph-dealer" className={labelClass}>Dealer</label><SelectMenu id="ph-dealer" label="Dealer" value={dealerId} onChange={pick(setDealerId)} options={[{ value: "", label: "All dealers", always: true }, ...(dealers.data?.rows ?? []).map((d) => ({ value: d.id, label: d.displayName }))]} /></div>}
        <div><label htmlFor="ph-from" className={labelClass}>From</label><input id="ph-from" type="date" value={from} max={to || undefined} onChange={(e) => pick(setFrom)(e.target.value)} className={inputClass} /></div>
        <div><label htmlFor="ph-to" className={labelClass}>To</label><input id="ph-to" type="date" value={to} min={from || undefined} onChange={(e) => pick(setTo)(e.target.value)} className={inputClass} /></div>
        <div className="flex gap-3 col-span-2 lg:col-span-4">
          <label htmlFor="ph-search" className="sr-only">Search</label>
          <input id="ph-search" type="search" value={search} maxLength={80} onChange={(e) => setSearch(e.target.value)} placeholder="Product name or number, e.g. PRD-00001" className={`${inputClass} flex-1 min-w-0`} />
          {filtered && <button type="button" className={btnOutline} onClick={reset}>Reset</button>}
        </div>
      </div>
      {problem && <FloatingNotice tone="bad" error onClose={() => setProblem(null)}>{problem}</FloatingNotice>}
      {loading && !data?.rows.length && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && !error && !loading && data.rows.length === 0 && <EmptyState title={filtered ? "Nothing matches these filters" : "No decisions yet"}>{filtered ? "Try another filter or press Reset." : "Products you approve, reject or archive will be listed here."}</EmptyState>}
      {data && !error && data.rows.length > 0 && (
        <>
          {listTop}
          {totalPages === 1 && <p className="mb-2 text-[12.5px] text-steel-500">{data.total} {data.total === 1 ? "product" : "products"}</p>}
          <Pager className="mb-3" page={page} totalPages={totalPages} onPage={go} summary={`${data.total} products · page ${page} of ${totalPages}`} />
          <ul className={`divide-y divide-line rounded-lg border border-line bg-white text-[13px] ${staleList(loading)}`} aria-busy={loading}>
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
                <div className="flex min-w-0 flex-1 basis-[280px] items-center gap-3">
                  <ProductThumb url={r.product?.photos[0]?.url ?? null} name={valueOf(r).name ?? "Product"} className="w-14 h-14 shrink-0" />
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-[14px] break-words">{valueOf(r).name}</p>
                    <p className="text-[12px] text-steel-500">{r.product?.number ?? valueOf(r).number}{dealer ? "" : ` · ${r.dealerName}`}</p>
                    <Badge event={outcomeOf(r)} />
                  </div>
                </div>
                <Fact label="Last change" value={formatDate(r.at)} sub={`by ${who(r)}`} />
                <div className="flex gap-2">
                  <button type="button" className={btnOutline} onClick={() => onView(r)}>View</button>
                  <button type="button" className={btnDanger} onClick={() => remove(r)}><Trash2 className="h-4 w-4" aria-hidden /> Delete</button>
                </div>
                {(valueOf(r).note ?? valueOf(r).dealerAsked) && <p className="w-full whitespace-pre-line break-words border-t border-line pt-3 text-[12.5px]"><span className="text-steel-500">Reason:</span> {valueOf(r).note ?? valueOf(r).dealerAsked}</p>}
              </li>
            ))}
          </ul>
          <Pager className="mt-4" page={page} totalPages={totalPages} onPage={go} summary={`${data.total} products · page ${page} of ${totalPages}`} />
        </>
      )}
    </div>
  );
}
