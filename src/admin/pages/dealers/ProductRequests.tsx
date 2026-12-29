import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { rupeesToPaise } from "../../../../supabase/functions/_shared/dealer/pricing";
import { PRODUCT_REQUEST_STATUSES } from "../../../../supabase/functions/_shared/dealer/types";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { SelectMenu, type SelectOption } from "../../../components/ui/SelectMenu";
import { useProductSelectOptions } from "../../../dealer/lib/productSelectOptions";
import { useAdminPendingOrdersRealtime } from "../../../dealer/lib/realtime";
import { goneFromOdoo, PRODUCT_STATUS, VEHICLE_LABELS, type ProductVehicle } from "../../../dealer/lib/productRequests";
import { ApiError } from "../../../dealer/lib/transport";
import { btnDanger, btnOutline, btnPrimary, EmptyState, ErrorState, formatDateTime, inputClass, labelClass, money, PageLoading, ProductThumb, Spinner, staleList, useWarm, useApi } from "../../../dealer/ui";
import { showFieldProblem } from "../../../lib/fieldProblem";
import { supabase } from "../../../lib/supabaseClient";
import { adminDealers, type AdminProductRequest } from "./adminDealerApi";
import { ADMIN_ACCENT_STYLE, Modal } from "./dealerAdminUi";
import { useDealerDetail } from "./DealerDetail";
import { ArchiveProductModal } from "./ArchiveProductModal";
import { ProductHistory } from "./ProductHistory";

/** Rows asked for at once; also the most the server sends. */
const BLOCK_SIZE = 50;
const pill = "inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap";

type Act = "approve" | "changes" | "reject" | "archive" | "keep";
/** Not a status: approved products whose dealer wants them gone. */
const REMOVALS = "removals";
const FILTERS: SelectOption[] = [
  ...PRODUCT_REQUEST_STATUSES.map((s) => ({ value: s, label: PRODUCT_STATUS[s].label })),
  { value: REMOVALS, label: "Dealer asks to remove" },
  { value: "", label: "All requests" },
];

/** The same page inside one dealer's own tabs. */
export function DealerProducts() {
  const { detail } = useDealerDetail();
  return <ProductRequests key={detail.dealer.id} dealer={detail.dealer.id} />;
}

const VIEWS = [["requests", "Requests"], ["history", "History"]] as const;
type View = (typeof VIEWS)[number][0];

/** Products dealers want to sell on Delite. Approving one creates it in Odoo. */
export function ProductRequests({ dealer }: { dealer?: string }) {
  // In the address, so a refresh or the back button keeps the tab.
  const [params, setParams] = useSearchParams();
  const view: View = VIEWS.find(([v]) => v === params.get("view"))?.[0] ?? "requests";
  const go = (next: View) => {
    setNotice(null);
    setDeleted(null);
    setParams(next === "requests" ? {} : { view: next });
  };
  const [version, setVersion] = useState(0);
  const [viewing, setViewing] = useState<{ title: string; product: AdminProductRequest | null } | null>(null);
  const [status, setStatus] = useState(dealer ? "" : "pending");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  /** The product just deleted from History. Its message is red, so it never looks like an approval. */
  const [deleted, setDeleted] = useState<string | null>(null);
  const [open, setOpen] = useState<{ kind: Act; request: AdminProductRequest } | null>(null);
  const { block, rowsOnPage } = blockFor(page, undefined, BLOCK_SIZE);
  const load = (wanted: string) => () => adminDealers.productRequests({ dealerId: dealer, page: block, pageSize: BLOCK_SIZE, ...(wanted === REMOVALS ? { askedRemoval: true } : { status: wanted || undefined }) });
  const { data, error, loading, reload } = useApi(load(status), [dealer, status, block]);
  useWarm(!!data && view === "requests", FILTERS.map((f) => load(f.value)));
  const waiting = useApi(() => adminDealers.openProductCount(dealer), [dealer]);
  const removals = waiting.data?.removals ?? 0;
  const refresh = () => {
    setVersion((n) => n + 1);
    reload();
    waiting.reload();
  };
  useAdminPendingOrdersRealtime(true, refresh);
  const totalPages = data ? pagesFor(data.total) : 1;
  const { go: goPage, listTop } = usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage });
  const show = (next: string) => {
    setStatus(next);
    setPage(1);
  };

  const finish = (text: string) => {
    setOpen(null);
    setDeleted(null);
    setNotice(text);
    refresh();
  };

  return (
    <div className={dealer ? "max-w-5xl" : "p-6 lg:p-10 max-w-5xl"} style={ADMIN_ACCENT_STYLE}>
      <h2 className="font-display uppercase text-[15px] mb-1">Product requests</h2>
      <p className="text-[12.5px] text-steel-500 mb-5">{dealer ? "Products this dealer wants to sell on Delite." : "Products dealers want to sell on Delite."} Approving one creates it in Odoo.</p>
      <div role="tablist" aria-label="Product requests" className="mb-5 inline-flex gap-1 rounded-xl bg-steel-100 p-1">
        {VIEWS.map(([value, label]) => (
          <button key={label} type="button" role="tab" aria-selected={view === value} onClick={() => go(value)} className={`h-9 rounded-lg px-4 text-[13px] font-semibold ${view === value ? "bg-white text-ink shadow-sm" : "text-steel-500 hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      {deleted && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-sale/40 bg-sale/10 px-4 py-3 text-[13px] font-semibold text-sale">
          <Trash2 className="h-5 w-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 basis-[200px]">{deleted} was deleted from History. You can restore it from the recycle bin.</span>
          <Link to="/admin/recycle-bin" className={btnDanger}>Open recycle bin</Link>
        </div>
      )}
      {notice && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800">
          <span className="min-w-0 flex-1 basis-[220px]">{notice}</span>
          {view !== "history" && <button type="button" className={btnOutline} onClick={() => go("history")}>View history</button>}
        </div>
      )}
      {view === "history" ? <ProductHistory dealer={dealer} version={version} onDeleted={(name) => { setNotice(null); setDeleted(name); refresh(); }} onView={(r) => setViewing({ title: r.product?.number ?? "Deleted product", product: r.product })} /> : <>
      <label className="sr-only" htmlFor="pr-status">Show</label>
      <div className="mb-4 max-w-[260px]"><SelectMenu id="pr-status" label="Show" value={status} onChange={show} options={FILTERS} /></div>
      {removals > 0 && status !== REMOVALS && (
        <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          {dealer ? `This dealer asks to remove ${removals} product${removals === 1 ? "" : "s"}.` : removals === 1 ? "A dealer asks to remove 1 product." : `Dealers ask to remove ${removals} products.`} <button type="button" onClick={() => show(REMOVALS)} className={btnOutline}>Show</button>
        </p>
      )}
      {loading && !data?.rows.length && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && !error && !loading && data.rows.length === 0 && <EmptyState title="No product requests">Nothing to show for this filter.</EmptyState>}
      {listTop}
      {data && !error && <Pager className="mb-3" page={page} totalPages={totalPages} onPage={goPage} summary={`${data.total} requests · page ${page} of ${totalPages}`} />}
      <ul className={`space-y-3 ${staleList(loading)}`} aria-busy={loading}>
        {!error && data && rowsOnPage(data.rows).map((r) => <Card key={r.id} request={r} onAct={(kind) => { setNotice(null); setOpen({ kind, request: r }); }} />)}
      </ul>
      {data && !error && <Pager className="mt-4" page={page} totalPages={totalPages} onPage={goPage} summary={`${data.total} requests · page ${page} of ${totalPages}`} />}
      </>}
      {viewing && (
        <Modal title={viewing.title} onClose={() => setViewing(null)} wide>
          {viewing.product
            ? <ul><Card request={viewing.product} onAct={(kind) => { const request = viewing.product!; setViewing(null); setNotice(null); setOpen({ kind, request }); }} /></ul>
            : <p className="text-[13px] text-steel-500">The dealer deleted this product before it was approved, so there is nothing more to show.</p>}
        </Modal>
      )}
      {open?.kind === "approve" && <ApproveModal request={open.request} onClose={() => setOpen(null)} onDone={finish} />}
      {open?.kind === "archive" && <ArchiveProductModal name={open.request.name} reason={open.request.removalReason ? "optional" : "needed"} countOrders={() => adminDealers.productOpenOrders(open.request.id)} archive={(note) => adminDealers.archiveProduct(open.request.id, note)} onClose={() => setOpen(null)} onDone={() => finish(`${open.request.name} was archived. You can bring it back any time in Products.`)} />}
      {(open?.kind === "changes" || open?.kind === "reject" || open?.kind === "keep") && <NoteModal kind={open.kind} request={open.request} onClose={() => setOpen(null)} onDone={finish} />}
    </div>
  );
}

function Card({ request: r, onAct }: { request: AdminProductRequest; onAct: (kind: Act) => void }) {
  const [linkError, setLinkError] = useState(false);
  const openInOdoo = async () => {
    setLinkError(false);
    const res = await supabase?.functions.invoke<{ url?: string }>("admin-odoo-link", { body: { model: "product.template", id: r.odooTemplateId } });
    if (res?.data?.url) window.open(res.data.url, "_blank", "noopener");
    else setLinkError(true);
  };
  const facts: [string, string | null][] = [
    ["For", VEHICLE_LABELS[r.vehicle]],
    ["Brand", r.brandName ? (r.brandId ? r.brandName : `${r.brandName} (not in Odoo)`) : null],
    ["Type", r.typeName],
    ["Fits", r.fits],
    ["Quantity", String(r.quantity)],
    ["GST", `${r.gstRate}%`],
    ["HSN", r.hsnCode],
    ["Weight", r.weightGrams ? `${r.weightGrams / 1000} kg` : null],
    ["SKU", r.sku],
    ["Barcode", r.barcode],
  ];
  const gone = goneFromOdoo(r);
  const label = gone ? (r.odooState === "deleted" ? "Deleted in Odoo" : "Archived in Odoo") : r.status === "approved" ? (r.published ? "Live on the website" : "Approved, hidden") : PRODUCT_STATUS[r.status].label;
  return (
    <li className="bg-white border border-line rounded-lg p-4 space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[12px] text-steel-500">{r.number}</span>
        <span className="font-semibold text-[14px] flex-1 min-w-[200px]">{r.name}</span>
        <span className={`${pill} ${PRODUCT_STATUS[gone ? "archived" : r.status].badge}`}>{label}</span>
      </div>
      <p className="text-[12px] text-steel-500"><Link to={`/admin/dealers/${r.dealerId}`} className="underline">{r.dealerName}</Link> · {formatDateTime(r.createdAt)}</p>
      <div className="flex flex-wrap gap-2">
        {r.photos.map((p, i) => p.url
          ? <a key={p.path} href={p.url} target="_blank" rel="noreferrer" aria-label={`Open photo ${i + 1}`}><ProductThumb url={p.url} name={r.name} className="w-20 h-20" /></a>
          : <ProductThumb key={p.path} url={null} name={r.name} className="w-20 h-20" />)}
      </div>
      <p className="whitespace-pre-line">{r.description}</p>
      <dl className="flex flex-wrap gap-x-5 gap-y-1">
        {facts.filter(([, value]) => value).map(([label, value]) => <div key={label} className="flex gap-1.5"><dt className="text-steel-500">{label}</dt><dd className="font-medium">{value}</dd></div>)}
      </dl>
      <p className="text-[14px]">Dealer's price <strong>{money(r.dealerPricePaise)}</strong> before GST{r.sellingPricePaise && r.status === "approved" ? <> · Selling at <strong>{money(r.sellingPricePaise)}</strong></> : null}</p>
      {r.note && <p className="border-l-[3px] border-line pl-3 whitespace-pre-line">Told the dealer: {r.note}</p>}
      {r.removalReason && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900 whitespace-pre-line"><strong>The dealer asks to remove this:</strong> {r.removalReason}</p>}
      {r.status === "archived" && r.odooState === "deleted" && <p className="text-steel-500">Deleted in Odoo, so it can't be unarchived.</p>}
      {r.lastError && r.status === "pending" && <p role="alert" className="text-sale">Last try failed: {r.lastError}</p>}
      <div className="flex flex-wrap gap-2">
      {(r.status === "pending" || r.status === "publishing") && (
        <>
          <button type="button" className={btnPrimary} onClick={() => onAct("approve")}>Approve</button>
          {r.status === "pending" && <><button type="button" className={btnOutline} onClick={() => onAct("changes")}>Ask for changes</button>
          <button type="button" className={btnDanger} onClick={() => onAct("reject")}>Reject</button></>}
        </>
      )}
      {r.odooTemplateId && (
        <>
          {r.status === "approved" && r.removalReason && !gone && <><button type="button" className={btnDanger} onClick={() => onAct("archive")}>Archive</button><button type="button" className={btnOutline} onClick={() => onAct("keep")}>Keep it</button></>}
          <Link to={`/admin/products?id=${r.odooTemplateId}`} className={btnOutline}>Open in Products</Link>
          {r.odooState !== "deleted" && <button type="button" className={btnOutline} onClick={openInOdoo}>Open in Odoo</button>}
        </>
      )}
      </div>
      {linkError && <span role="alert" className="ml-2 text-sale">Couldn't open Odoo.</span>}
    </li>
  );
}

function ApproveModal({ request: r, onClose, onDone }: { request: AdminProductRequest; onClose: () => void; onDone: (text: string) => void }) {
  const options = useApi(() => adminDealers.productOptions(), []);
  const menus = useProductSelectOptions(options.data);
  const [name, setName] = useState(r.name);
  const [description, setDescription] = useState(r.description);
  const [vehicle, setVehicle] = useState<ProductVehicle>(r.vehicle);
  const [brand, setBrand] = useState(r.brandId ? String(r.brandId) : "");
  const [type, setType] = useState(r.typeId ? String(r.typeId) : "");
  const [price, setPrice] = useState(r.sellingPricePaise ? String(r.sellingPricePaise / 100) : "");
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const approve = async () => {
    setProblem(null);
    if (name.trim().length < 5) return void showFieldProblem("pa-name", "Product name needs at least 5 characters.");
    if (description.trim().length < 20) return void showFieldProblem("pa-desc", "Description needs at least 20 characters.");
    if (!price.trim() || !(Number(price) >= 1)) return void showFieldProblem("pa-price", "Enter the price customers will pay, in rupees.");
    setBusy(true);
    try {
      const res = await adminDealers.approveProduct({ id: r.id, updatedAt: r.updatedAt, name: name.trim(), description: description.trim(), vehicle, brandId: brand ? Number(brand) : null, typeId: type ? Number(type) : null, sellingPricePaise: rupeesToPaise(Number(price)), publish });
      onDone(`${name.trim()} was created in Odoo${res.request.published ? " and will show on the website shortly" : " and is hidden from the website"}.${res.photosFailed ? ` ${res.photosFailed} extra photo${res.photosFailed === 1 ? "" : "s"} could not be added; add them in Odoo.` : ""}`);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't approve this product");
      setBusy(false);
    }
  };

  const low = Number(price) > 0 && rupeesToPaise(Number(price)) < r.dealerPricePaise;
  return (
    <Modal title={`Approve ${r.number}`} onClose={busy ? () => {} : onClose}>
      <div className="space-y-4 text-[13.5px]">
        <div><label htmlFor="pa-name" className={labelClass}>Product name</label><input id="pa-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} className={inputClass} /></div>
        <div><label htmlFor="pa-desc" className={labelClass}>Description</label><textarea id="pa-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={4000} className={`${inputClass} h-auto py-2`} /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div><label htmlFor="pa-vehicle" className={labelClass}>For</label><SelectMenu id="pa-vehicle" label="For" value={vehicle} onChange={(x) => setVehicle(x as ProductVehicle)} options={menus.vehicles} /></div>
          <div><label htmlFor="pa-brand" className={labelClass}>Brand</label><SelectMenu id="pa-brand" label="Brand" value={brand} onChange={setBrand} options={menus.brands} placeholder={r.brandName ?? undefined} /></div>
          <div><label htmlFor="pa-type" className={labelClass}>Type</label><SelectMenu id="pa-type" label="Type" value={type} onChange={setType} options={menus.types} placeholder={r.typeName ?? undefined} /></div>
        </div>
        {r.brandName && !r.brandId && <p className="text-[12.5px] text-steel-500">The dealer typed the brand "{r.brandName}", which is not in Odoo.</p>}
        <div>
          <label htmlFor="pa-price" className={labelClass}>Selling price on the website (₹)</label>
          <input id="pa-price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" maxLength={10} className={inputClass} />
          <p className="mt-1 text-[12.5px] text-steel-500">The dealer wants {money(r.dealerPricePaise)} plus {r.gstRate}% GST. Odoo's tax rates are set to 0%, so include GST in this price.</p>
          {low && <p role="status" className="mt-1 text-[12.5px] text-sale">This is lower than the dealer's price.</p>}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Show it on the website straight away</label>
        {problem && <p role="alert" className="text-sale">{problem}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} disabled={busy} onClick={approve}>{busy && <Spinner />} {busy ? "Creating in Odoo…" : "Approve and create in Odoo"}</button>
          <button type="button" className={btnOutline} disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

const NOTES = {
  changes: { title: "Ask for changes to", label: "What should the dealer change?", empty: "Tell the dealer what to change.", button: "Send back", done: "was sent back to the dealer", send: adminDealers.requestProductChanges },
  reject: { title: "Reject", label: "Reason (the dealer sees this)", empty: "Tell the dealer why.", button: "Reject", done: "was rejected", send: adminDealers.rejectProduct },
  keep: { title: "Keep", label: "Why it stays (the dealer sees this)", empty: "Tell the dealer why.", button: "Keep it", done: "stays on Delite", send: adminDealers.keepProduct },
};

function NoteModal({ kind, request: r, onClose, onDone }: { kind: keyof typeof NOTES; request: AdminProductRequest; onClose: () => void; onDone: (text: string) => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const words = NOTES[kind];
  const send = async () => {
    if (!note.trim()) return void showFieldProblem("pn-note", words.empty);
    setBusy(true);
    setProblem(null);
    try {
      await words.send(r.id, note.trim());
      onDone(`${r.name} ${words.done}.`);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't save");
      setBusy(false);
    }
  };
  return (
    <Modal title={`${words.title} ${r.number}`} onClose={onClose}>
      <div className="space-y-4 text-[13.5px]">
        <div><label htmlFor="pn-note" className={labelClass}>{words.label}</label><textarea id="pn-note" value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={1000} className={`${inputClass} h-auto py-2`} /></div>
        {problem && <p role="alert" className="text-sale">{problem}</p>}
        <div className="flex gap-2">
          <button type="button" className={kind === "reject" ? btnDanger : btnPrimary} disabled={busy} onClick={send}>{busy && <Spinner />} {words.button}</button>
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
