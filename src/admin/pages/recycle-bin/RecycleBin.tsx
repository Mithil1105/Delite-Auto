import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { Pager } from "../../../components/ui/Pager";
import { ApiError } from "../../../dealer/lib/transport";
import { btnOutline, btnPrimary, EmptyState, ErrorState, formatDate, inputClass, labelClass, PageLoading, ProductThumb, Spinner, useApi } from "../../../dealer/ui";
import { showFieldProblem } from "../../../lib/fieldProblem";
import { adminDealers } from "../dealers/adminDealerApi";
import { ADMIN_ACCENT_STYLE } from "../dealers/dealerAdminUi";
import { Fact, valueOf } from "../dealers/ProductHistory";

/** What was deleted from the History of Product requests. Restore puts it back; after the saved number of days the server removes it. */
export default function RecycleBin() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(() => adminDealers.productBin({ page }), [page]);
  const [notice, setNotice] = useState<{ text: string; restored?: boolean } | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const restore = async (id: string, name: string) => {
    setRestoring(id);
    setProblem(null);
    setNotice(null);
    try {
      await adminDealers.restoreProductHistory(id);
      if (data?.rows.length === 1 && page > 1) setPage(page - 1);
      setNotice({ text: `${name} is back in History.`, restored: true });
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't restore this. Please try again");
    } finally {
      setRestoring(null);
      reload();
    }
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="p-6 lg:p-10 max-w-5xl" style={ADMIN_ACCENT_STYLE}>
      <h2 className="font-display uppercase text-[15px] mb-1">Recycle bin</h2>
      <p className="text-[12.5px] text-steel-500 mb-5">What you delete from the History of Product requests stays here until its last day.</p>
      {notice && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800">
          <span className="min-w-0 flex-1 basis-[220px]">{notice.text}</span>
          {notice.restored && <Link to="/admin/dealer-products?view=history" className={btnOutline}>View history</Link>}
        </div>
      )}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && !error && <PageLoading />}
      {data && !error && <>
      <KeepDays key={data.days} days={data.days} onSaved={(saved) => { setNotice({ text: `Saved. Items are removed ${saved === 1 ? "1 day" : `${saved} days`} after you delete them.` }); setPage(1); reload(); }} />
      {problem && <p role="alert" className="mb-3 text-[13px] text-sale">{problem}</p>}
      {data.rows.length === 0 ? <EmptyState title="The recycle bin is empty">What you delete from History comes here.</EmptyState> : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-white text-[13px]" aria-busy={loading}>
          {data.rows.map((r) => {
            const name = valueOf(r).name ?? "Product";
            const left = Math.max(1, Math.ceil((Date.parse(r.goneAt) - Date.now()) / 86_400_000));
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
                <div className="flex min-w-0 flex-1 basis-[280px] items-center gap-3">
                  <ProductThumb url={r.product?.photos[0]?.url ?? null} name={name} className="w-14 h-14 shrink-0" />
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-[14px] break-words">{name}</p>
                    <p className="text-[12px] text-steel-500">{r.product?.number ?? valueOf(r).number} · {r.dealerName}</p>
                    <span className="inline-block rounded-full bg-sale/10 px-2 py-0.5 text-[11.5px] font-semibold text-sale">Deleted</span>
                  </div>
                </div>
                <Fact label="Deleted on" value={formatDate(r.deletedAt)} sub={r.deletedBy ? `by ${r.deletedBy}` : undefined} />
                <Fact label="Removed for good on" value={formatDate(r.goneAt)} sub={<span className="font-semibold text-amber-800">{left === 1 ? "1 day left" : `${left} days left`}</span>} />
                <button type="button" className={btnOutline} disabled={restoring !== null} onClick={() => restore(r.entityId ?? "", name)}>{restoring === r.entityId ? <Spinner /> : <RotateCcw className="h-4 w-4" aria-hidden />} Restore</button>
              </li>
            );
          })}
        </ul>
      )}
      {data.total > data.pageSize && <Pager className="mt-4" page={page} totalPages={pages} onPage={setPage} summary={`Page ${page} of ${pages}`} />}
      </>}
    </div>
  );
}

function KeepDays({ days, onSaved }: { days: number; onSaved: (days: number) => void }) {
  const [value, setValue] = useState(String(days));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const next = Number(value);
  const save = async () => {
    if (!Number.isInteger(next) || next < 1 || next > 365) return void showFieldProblem("bin-days", "Enter a number of days from 1 to 365.");
    setBusy(true);
    setProblem(null);
    try {
      await adminDealers.setProductBinDays(next);
      onSaved(next);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-4 rounded-lg border border-line bg-white p-4">
      <label htmlFor="bin-days" className={labelClass}>Remove items after (days)</label>
      <div className="flex flex-wrap gap-2">
        <input id="bin-days" type="number" min={1} max={365} value={value} onChange={(e) => setValue(e.target.value)} className={`${inputClass} !w-28`} />
        <button type="button" className={btnPrimary} disabled={busy || value.trim() === "" || next === days} onClick={save}>{busy && <Spinner />} Save</button>
      </div>
      {value.trim() !== "" && next >= 1 && next < days && <p role="status" className="mt-2 text-[12.5px] text-amber-800">Anything deleted more than {next} {next === 1 ? "day" : "days"} ago will be removed as soon as you save.</p>}
      {problem && <p role="alert" className="mt-2 text-[13px] text-sale">{problem}</p>}
    </div>
  );
}
