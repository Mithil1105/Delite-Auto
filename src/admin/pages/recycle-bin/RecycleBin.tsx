import { useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { ApiError } from "../../../dealer/lib/transport";
import { btnOutline, btnPrimary, EmptyState, ErrorState, formatDate, inputClass, labelClass, PageLoading, ProductThumb, Spinner, staleList, useApi } from "../../../dealer/ui";
import { formatINR } from "../../../lib/format";
import { showFieldProblem } from "../../../lib/fieldProblem";
import { mediaPublicUrl } from "../../../services/cms/publishedCmsService";
import { useHiddenRows } from "../../components/BinDelete";
import { FloatingNotice } from "../../components/FloatingNotice";
import { BIN_BLOCK_SIZE, listBin, restoreFromBin, type BinItem, type BinKind } from "../../services/recycleBin";
import { adminDealers } from "../dealers/adminDealerApi";
import { ADMIN_ACCENT_STYLE } from "../dealers/dealerAdminUi";
import { Fact, valueOf } from "../dealers/ProductHistory";
import { priceText } from "../services/ServicesList";

/** One loader for the count and the list, so both use the same remembered answer. */
const productBin = (block: number) => () => adminDealers.productBin({ page: block, pageSize: BIN_BLOCK_SIZE });

type Section = "product" | BinKind;
const SECTIONS: { id: Section; label: string; empty: string; back: string; to: string }[] = [
  { id: "product", label: "Products", empty: "What you delete from the History of Product requests comes here.", back: "History", to: "/admin/dealer-products?view=history" },
  { id: "service", label: "Services", empty: "What you delete from Services comes here.", back: "Services", to: "/admin/services" },
  { id: "service_enquiry", label: "Service enquiries", empty: "When you delete a service, its enquiries come here.", back: "Enquiries", to: "/admin/service-enquiries" },
  { id: "order", label: "Orders", empty: "What you delete from Orders comes here.", back: "Orders", to: "/admin/orders" },
  { id: "payment", label: "Payments", empty: "What you delete from Payments comes here.", back: "Payments", to: "/admin/payments" },
  { id: "dealer_order", label: "Dealer orders", empty: "What you delete from Dealer orders comes here.", back: "Dealer orders", to: "/admin/dealer-orders" },
];

/**
 * What was deleted in the admin panel, one section per kind. Restore puts it back. After the saved number of days it
 * leaves this page too; the data itself always stays in the database.
 */
export default function RecycleBin() {
  const [params, setParams] = useSearchParams();
  const section = SECTIONS.find((s) => s.id === params.get("section")) ?? SECTIONS[0];
  const products = useApi(productBin(1), []);
  const others = useApi(() => listBin("order", 1), []);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<{ text: string; restored?: boolean } | null>(null);
  const days = others.data?.days ?? products.data?.days;
  const count = (id: Section) => (id === "product" ? products.data?.total : others.data && (others.data.counts[id] ?? 0));
  const recount = () => {
    products.refresh();
    others.refresh();
  };
  const restored = (name: string) => {
    setNotice({ text: `${name} is back in ${section.back}`, restored: true });
    recount();
  };
  return (
    <div className="p-4 sm:p-6 lg:p-10 max-w-5xl" style={ADMIN_ACCENT_STYLE}>
      <h2 className="font-display uppercase text-[15px] mb-1">Recycle bin</h2>
      <p className="text-[12.5px] text-steel-500 mb-5">What you delete stays here until its last day.</p>
      {days !== undefined && <KeepDays key={days} days={days} onSaved={(saved) => { setNotice({ text: `Saved. Items are removed ${saved === 1 ? "1 day" : `${saved} days`} after you delete them` }); setVersion((v) => v + 1); recount(); }} />}
      <div role="tablist" aria-label="Sections" className="mb-4 flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={s.id === section.id} onClick={() => { setNotice(null); setParams({ section: s.id }, { replace: true }); }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-[13.5px] font-medium transition-colors ${s.id === section.id ? "border-ink bg-ink text-white" : "border-line bg-white hover:bg-steel-50"}`}>
            {s.label}
            {!!count(s.id) && <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold ${s.id === section.id ? "bg-white text-ink" : "bg-steel-100"}`}>{count(s.id)}</span>}
          </button>
        ))}
      </div>
      {notice && (
        <FloatingNotice tone="good" onClose={() => setNotice(null)} action={notice.restored && <Link to={section.to} className={btnOutline}>Open {section.back}</Link>}>{notice.text}</FloatingNotice>
      )}
      {section.id === "product" ? <ProductSection key={version} empty={section.empty} onRestored={restored} /> : <ItemSection key={`${section.id}${version}`} kind={section.id} empty={section.empty} onRestored={restored} />}
    </div>
  );
}

function ProductSection({ empty, onRestored }: { empty: string; onRestored: (name: string) => void }) {
  const [page, setPage] = useState(1);
  const { block, rowsOnPage } = blockFor(page, undefined, BIN_BLOCK_SIZE);
  const list = useApi(productBin(block), [block]);
  const { hide, show, keep } = useHiddenRows();
  const rows = list.data && rowsOnPage(keep(list.data.rows, (r) => r.entityId)).map((r) => {
    const name = valueOf(r).name ?? "Product";
    return {
      id: r.entityId ?? "", key: String(r.id), name, deletedAt: r.deletedAt, deletedBy: r.deletedBy, goneAt: r.goneAt,
      picture: <ProductThumb url={r.product?.photos[0]?.url ?? null} name={name} className="w-14 h-14 shrink-0" />,
      detail: `${r.product?.number ?? valueOf(r).number} · ${r.dealerName}`,
    };
  });
  return <Items list={list} rows={rows} total={list.data?.total ?? 0} page={page} setPage={setPage} hide={hide} show={show} empty={empty}
    restore={(id) => adminDealers.restoreProductHistory(id)} onRestored={onRestored} />;
}

/** Title, picture and the line under it, for each kind of item. */
function describe(kind: BinKind, r: BinItem): Pick<Row, "name" | "detail" | "picture"> {
  if (kind === "service") {
    const price = priceText({ price: r.amount, priceFrom: !!r.priceFrom });
    const enquiries = r.enquiries ? `${r.enquiries} ${r.enquiries === 1 ? "enquiry" : "enquiries"}` : null;
    return { name: r.title, detail: [r.customer, price, enquiries].filter(Boolean).join(" · "), picture: <ProductThumb url={r.image ? mediaPublicUrl(r.image) : null} name={r.title} className="w-14 h-14 shrink-0" /> };
  }
  if (kind === "service_enquiry") return { name: r.title, detail: [r.service, r.choice, r.customer, formatDate(r.createdAt)].filter(Boolean).join(" · ") };
  const amount = formatINR(r.amount ?? 0);
  return {
    name: kind === "payment" ? `Payment of ${amount}` : r.title,
    detail: [kind === "payment" ? r.title : amount, r.customer, r.method && (r.method === "cod" ? "COD" : "Online"), r.status?.replace(/_/g, " "), formatDate(r.createdAt)].filter(Boolean).join(" · "),
  };
}

function ItemSection({ kind, empty, onRestored }: { kind: BinKind; empty: string; onRestored: (name: string) => void }) {
  const [page, setPage] = useState(1);
  const { block, rowsOnPage } = blockFor(page, undefined, BIN_BLOCK_SIZE);
  const list = useApi(() => listBin(kind, block), [kind, block]);
  const { hide, show, keep } = useHiddenRows();
  const rows = list.data && rowsOnPage(keep(list.data.rows, (r) => r.id)).map((r) => ({
    ...describe(kind, r), id: r.id, key: r.id, deletedAt: r.deletedAt, deletedBy: r.deletedBy, goneAt: r.goneAt,
  }));
  return <Items list={list} rows={rows} total={list.data?.total ?? 0} page={page} setPage={setPage} hide={hide} show={show} empty={empty} restore={(id) => restoreFromBin(kind, id)} onRestored={onRestored} />;
}

interface Row { id: string; key: string; name: string; detail: string; picture?: ReactNode; deletedAt: string; deletedBy: string | null; goneAt: string }

function Items({ list, rows, total, page, setPage, hide, show, empty, restore, onRestored }: {
  list: { error: ApiError | null; loading: boolean; reload: () => void; refresh: () => void };
  rows: Row[] | null;
  total: number;
  page: number;
  setPage: (page: number) => void;
  hide: (id: string) => void;
  show: (id: string) => void;
  empty: string;
  restore: (id: string) => Promise<unknown>;
  onRestored: (name: string) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const pages = pagesFor(total);
  const { go, listTop } = usePaging({ page, totalPages: rows && !list.loading && !list.error ? pages : null, setPage });
  const putBack = async (row: Row) => {
    hide(row.id);
    if (rows?.length === 1 && page > 1) setPage(page - 1);
    setProblem(null);
    try {
      await restore(row.id);
      onRestored(row.name);
    } catch (err) {
      show(row.id);
      setProblem(err instanceof Error ? err.message : "Couldn't restore this. Please try again");
    } finally {
      list.refresh();
    }
  };
  const pager = (className: string) => <Pager className={className} page={page} totalPages={pages} onPage={go} summary={`${total} items · page ${page} of ${pages}`} />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  if (!rows || (list.loading && rows.length === 0)) return <PageLoading />;
  return (
    <>
      {problem && <FloatingNotice tone="bad" error onClose={() => setProblem(null)}>{problem}</FloatingNotice>}
      {rows.length === 0 ? <EmptyState title="Nothing here">{empty}</EmptyState> : (
        <>
          {listTop}
          {pager("mb-3")}
          <ul className={`divide-y divide-line rounded-lg border border-line bg-white text-[13px] ${staleList(list.loading)}`} aria-busy={list.loading}>
            {rows.map((r) => {
              const left = Math.max(1, Math.ceil((Date.parse(r.goneAt) - Date.now()) / 86_400_000));
              return (
                <li key={r.key} className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
                  <div className="flex min-w-0 flex-1 basis-[280px] items-center gap-3">
                    {r.picture}
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold text-[14px] break-words">{r.name}</p>
                      <p className="text-[12px] text-steel-500 break-words">{r.detail}</p>
                      <span className="inline-block rounded-full bg-sale/10 px-2 py-0.5 text-[11.5px] font-semibold text-sale">Deleted</span>
                    </div>
                  </div>
                  <Fact label="Deleted on" value={formatDate(r.deletedAt)} sub={r.deletedBy ? `by ${r.deletedBy}` : undefined} />
                  <Fact label="Removed on" value={formatDate(r.goneAt)} sub={<span className="font-semibold text-amber-800">{left === 1 ? "1 day left" : `${left} days left`}</span>} />
                  <button type="button" className={btnOutline} onClick={() => putBack(r)}><RotateCcw className="h-4 w-4" aria-hidden /> Restore</button>
                </li>
              );
            })}
          </ul>
          {pager("mt-4")}
        </>
      )}
    </>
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
