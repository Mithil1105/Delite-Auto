import { useEffect, useMemo, useState } from "react";
import { Archive, ArchiveRestore, ExternalLink, Eye, EyeOff, Search } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Pager } from "../../../components/ui/Pager";
import { SelectMenu, type SelectOption } from "../../../components/ui/SelectMenu";
import { useAuth } from "../../../context/AuthContext";
import { ApiError } from "../../../dealer/lib/transport";
import { btnDanger, btnOutline, btnPrimary, EmptyState, ErrorState, money, PageLoading, ProductThumb, Spinner, staleList, useApi } from "../../../dealer/ui";
import { useDebounced } from "../../../hooks/useDebounced";
import { supabase } from "../../../lib/supabaseClient";
import { matchesSearch } from "../../../../supabase/functions/_shared/search";
import { adminDealers, type WebsiteProductRow } from "../dealers/adminDealerApi";
import { ArchiveProductModal } from "../dealers/ArchiveProductModal";
import { ADMIN_ACCENT_STYLE, Modal } from "../dealers/dealerAdminUi";

type State = WebsiteProductRow["state"];
const STATE: Record<State, [label: string, badge: string]> = {
  live: ["On website", "bg-emerald-100 text-emerald-800"],
  hidden: ["Hidden", "bg-amber-100 text-amber-800"],
  archived: ["Archived", "bg-steel-100 text-steel-700"],
  deleted: ["Deleted in Odoo", "bg-sale/10 text-sale"],
};
const FILTERS: SelectOption[] = [
  { value: "", label: "All except archived" },
  { value: "live", label: "On website" },
  { value: "hidden", label: "Hidden" },
  { value: "archived", label: "Archived" },
];

const PAGE_SIZE = 20;

function StateBadge({ state }: { state: State }) {
  const [label, badge] = STATE[state];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap ${badge}`}>{label}</span>;
}

/**
 * Every product in Odoo. Click one to hide or show it on the website, archive it or bring it back.
 * The first page comes from the server at once. The whole list follows behind it, and from then on filters, search and
 * pages are worked out here without waiting for anything.
 */
export default function ProductBrowser() {
  const { adminRole } = useAuth();
  const canChange = adminRole === "owner" || adminRole === "admin";
  // ?id=738 opens that product, for the link from Product requests.
  const [params, setParams] = useSearchParams();
  const linked = Number(params.get("id")) || null;
  const [state, setState] = useState("");
  const [search, setSearch] = useState("");
  const words = useDebounced(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<WebsiteProductRow | null>(null);
  const whole = useApi(() => adminDealers.allWebsiteProducts(), []);
  // What was just changed here, until the list itself has been read again.
  const [changed, setChanged] = useState<ReadonlyMap<number, WebsiteProductRow>>(new Map());
  useEffect(() => setChanged(new Map()), [whole.data]);
  const everything = whole.data?.rows ?? null;
  const here = useMemo(() => {
    if (!everything) return null;
    const found = everything
      .map((p) => changed.get(p.templateId) ?? p)
      .filter((p) => (state ? p.state === state : p.state !== "archived") && matchesSearch([p.name, p.sku, p.variantSkus], search));
    return { rows: found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: found.length, page, pageSize: PAGE_SIZE };
  }, [everything, changed, state, search, page]);
  const asked = useApi(() => (everything ? Promise.resolve(null) : adminDealers.websiteProducts({ state: state || undefined, search: words || undefined, page })), [!everything, state, words, page]);
  const data = here ?? asked.data;
  const error = here ? null : asked.error;
  const loading = !here && asked.loading;
  const one = useApi(() => (linked ? adminDealers.websiteProduct(linked) : Promise.resolve({ product: null })), [linked]);
  const shown = open ?? (linked && one.data?.product?.templateId === linked ? one.data.product : null);
  const close = () => {
    setOpen(null);
    if (linked) setParams({}, { replace: true });
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  // Hiding or archiving the last product of the last page leaves that page empty: go to the one before.
  useEffect(() => {
    if (data && page > pages) setPage(pages);
  }, [data, page, pages]);
  const pager = (className: string) => data && data.total > 0 && <Pager className={className} page={page} totalPages={pages} onPage={setPage} summary={`${data.total} ${data.total === 1 ? "product" : "products"} · page ${page} of ${pages}`} />;

  return (
    <div className="p-4 sm:p-6 lg:p-10" style={ADMIN_ACCENT_STYLE}>
      <h2 className="font-display uppercase text-[15px] mb-1">Products</h2>
      <p className="text-[12.5px] text-steel-500 mb-5">{canChange ? "Click a product to hide, show or archive it." : "Click a product to see it."} Names, prices and photos are changed in Odoo.</p>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-full sm:w-[220px]"><SelectMenu id="pb-state" label="Show" value={state} onChange={(v) => { setState(v); setPage(1); }} options={FILTERS} /></div>
        <div className="relative min-w-0 flex-1 basis-[220px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-steel-500" aria-hidden />
          <input type="search" aria-label="Search products" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search by name or SKU" className="w-full h-10 pl-9 pr-3 border border-line rounded-md bg-white text-[13.5px] focus:outline-none focus:border-ink" />
        </div>
      </div>
      {linked && one.error && <div className="mb-4"><ErrorState error={one.error} onRetry={one.reload} /></div>}
      {pager("mb-3")}
      {error && <ErrorState error={error} onRetry={asked.reload} />}
      {loading && !data?.rows.length && <PageLoading />}
      {data && !error && !loading && data.rows.length === 0 && <EmptyState title="No products found">{search.trim() ? "Try another word or another filter." : "Nothing to show for this filter."}</EmptyState>}
      {data && !error && data.rows.length > 0 && (
        <div className={`rounded-lg border border-line bg-white overflow-x-auto ${staleList(loading)}`} aria-busy={loading}>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-wide text-steel-500">
                <th className="p-3 font-medium">Product</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 font-medium">Price</th>
                {["SKU", "Vehicle", "Brand", "Variants", "Odoo ID"].map((h) => <th key={h} className="hidden p-3 font-medium lg:table-cell">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.rows.map((p) => (
                <tr key={p.templateId} className="cursor-pointer hover:bg-steel-50" onClick={() => setOpen(p)}>
                  <td className="p-3">
                    <button type="button" className="flex items-center gap-2.5 text-left" aria-label={`Open ${p.name}`}>
                      <ProductThumb url={p.imageUrl} name={p.name} className="w-11 h-11 shrink-0" />
                      <span className="font-medium line-clamp-2">{p.name}</span>
                    </button>
                  </td>
                  <td className="p-3"><StateBadge state={p.state} /></td>
                  <td className="p-3 whitespace-nowrap">{money(p.pricePaise)}</td>
                  <td className="hidden p-3 text-steel-500 lg:table-cell">{p.sku ?? "—"}</td>
                  <td className="hidden p-3 text-steel-500 capitalize lg:table-cell">{p.vehicle ?? "—"}</td>
                  <td className="hidden p-3 text-steel-500 lg:table-cell">{p.brand ?? "—"}</td>
                  <td className="hidden p-3 text-steel-500 lg:table-cell">{p.variants}</td>
                  <td className="hidden p-3 font-mono text-[12px] text-steel-500 lg:table-cell">{p.templateId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pager("mt-4")}
      {shown && <ProductWindow key={shown.templateId} product={shown} canChange={canChange} onClose={close} onChanged={(next) => { setOpen(next); setChanged((old) => new Map(old).set(next.templateId, next)); whole.reload(); asked.reload(); }} />}
    </div>
  );
}

const DONE: Record<Exclude<State, "deleted">, string> = {
  live: "Shown on the website. It can take a short while to appear.",
  hidden: "Hidden from the website.",
  archived: "Archived. You can bring it back any time with Unarchive.",
};

function ProductWindow({ product: p, canChange, onClose, onChanged }: { product: WebsiteProductRow; canChange: boolean; onClose: () => void; onChanged: (next: WebsiteProductRow) => void }) {
  const [busy, setBusy] = useState<"visible" | "unarchive" | "odoo" | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = (state: Exclude<State, "deleted">) => {
    setNotice(DONE[state]);
    onChanged({ ...p, state, ...(state === "archived" ? { removalReason: null } : {}) });
  };
  const run = async (kind: "visible" | "unarchive", work: () => Promise<{ state: Exclude<State, "deleted"> }>) => {
    setBusy(kind);
    setNotice(null);
    setProblem(null);
    try {
      changed((await work()).state);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "That didn't work. Please try again");
    } finally {
      setBusy(null);
    }
  };
  const openInOdoo = async () => {
    setBusy("odoo");
    setProblem(null);
    const res = await supabase?.functions.invoke<{ url?: string }>("admin-odoo-link", { body: { model: "product.template", id: p.templateId } });
    setBusy(null);
    if (res?.data?.url) window.open(res.data.url, "_blank", "noopener");
    else setProblem("Couldn't open Odoo. Please try again");
  };
  const facts: [string, string | null][] = [["Price", money(p.pricePaise)], ["SKU", p.sku], ["Vehicle", p.vehicle], ["Brand", p.brand], ["Variants", String(p.variants)], ["Odoo ID", String(p.templateId)], ["Dealer", p.dealerName]];
  const live = p.state === "live";
  return (
    <>
      <Modal title="Product" onClose={onClose}>
        <div className="space-y-4 text-[13.5px]">
          <div className="flex flex-wrap items-start gap-4">
            <ProductThumb url={p.imageUrl} name={p.name} className="w-28 h-28 shrink-0" />
            <div className="min-w-0 flex-1 basis-[180px] space-y-2">
              <p className="text-[15px] font-semibold break-words">{p.name}</p>
              <StateBadge state={p.state} />
            </div>
          </div>
          <dl className="flex flex-wrap gap-x-5 gap-y-1">
            {facts.filter(([, value]) => value).map(([label, value]) => <div key={label} className="flex gap-1.5"><dt className="text-steel-500">{label}</dt><dd className="font-medium capitalize">{value}</dd></div>)}
          </dl>
          {p.removalReason && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900 whitespace-pre-line"><strong>The dealer asks to remove this:</strong> {p.removalReason}</p>}
          {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">{notice}</p>}
          {problem && <p role="alert" className="text-sale">{problem}</p>}
          <div className="flex flex-wrap gap-2">
            {canChange && (live || p.state === "hidden") && (
              <button type="button" className={live ? btnOutline : btnPrimary} disabled={!!busy} onClick={() => run("visible", () => adminDealers.setWebsiteProductVisible(p.templateId, !live))}>
                {busy === "visible" ? <Spinner /> : live ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />} {live ? "Hide from website" : "Show on website"}
              </button>
            )}
            {canChange && p.state === "archived" && (
              <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => run("unarchive", () => adminDealers.unarchiveWebsiteProduct(p.templateId))}>
                {busy === "unarchive" ? <Spinner /> : <ArchiveRestore className="h-4 w-4" aria-hidden />} Unarchive
              </button>
            )}
            {live && <a className={btnOutline} href={`/product/${p.slug}`} target="_blank" rel="noreferrer"><Eye className="h-4 w-4" aria-hidden /> Preview</a>}
            {p.state !== "deleted" && <button type="button" className={btnOutline} disabled={!!busy} onClick={openInOdoo}>{busy === "odoo" ? <Spinner /> : <ExternalLink className="h-4 w-4" aria-hidden />} Open in Odoo</button>}
            {canChange && p.state !== "archived" && <button type="button" className={btnDanger} disabled={!!busy} onClick={() => { setNotice(null); setProblem(null); setArchiving(true); }}><Archive className="h-4 w-4" aria-hidden /> Archive</button>}
          </div>
          {canChange && p.state === "archived" && <p className="text-[12.5px] text-steel-500">It comes back hidden. Press "Show on website" when it is ready.</p>}
        </div>
      </Modal>
      {archiving && (
        <ArchiveProductModal
          name={p.name}
          reason={!p.dealerName ? "none" : p.removalReason ? "optional" : "needed"}
          countOrders={() => adminDealers.websiteProductOpenOrders(p.templateId)}
          archive={(note) => adminDealers.archiveWebsiteProduct(p.templateId, note)}
          onClose={() => setArchiving(false)}
          onDone={() => { setArchiving(false); changed("archived"); }}
        />
      )}
    </>
  );
}
