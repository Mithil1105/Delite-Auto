import { useCallback, useMemo, useRef, useState, type MouseEvent } from "react";
import { X } from "lucide-react";
import { ApiError } from "../../../dealer/lib/transport";
import { btnOutline, btnPrimary, ErrorState, inputClass, labelClass, money, Spinner, useApi } from "../../../dealer/ui";
import { adminDealers, type MasterProduct } from "./adminDealerApi";
import { Modal } from "./dealerAdminUi";
import { assignedVariantIds, filterProducts, fullyAdded, NO_COMPANY, useMasterCatalogue, type PickerProduct } from "./masterCatalogue";
import { Gallery, Picture, useCatalogDetail } from "./ProductGallery";
import { Loader } from "../../../components/ui/Loader";

type Variant = MasterProduct["variants"][number];

const canPick = (v: Variant) => !v.assigned && v.purchasable;
const PER_PAGE = 20;
/** The most products the server adds in one request. */
const ASSIGN_BATCH = 200;

/** "Add products to this dealer": clicking a row ticks it; clicking the picture or name previews it. */
export function PickerModal({ dealerId, onClose, onDone }: { dealerId: string; onClose: () => void; onDone: (n: number) => void }) {
  const [q, setQ] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  const [company, setCompany] = useState("");
  const [hideAdded, setHideAdded] = useState(false);
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<PickerProduct | null>(null);
  const catalogue = useMasterCatalogue();
  const already = useApi(() => assignedVariantIds(dealerId), [dealerId]);

  const products = useMemo(
    () => catalogue.products.map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v, assigned: already.data?.has(v.variantId) ?? false })) })),
    [catalogue.products, already.data]
  );
  const companies = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) counts.set(p.company ?? NO_COMPANY, (counts.get(p.company ?? NO_COMPANY) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => (a === NO_COMPANY ? 1 : b === NO_COMPANY ? -1 : a.localeCompare(b)));
  }, [products]);

  const matches = filterProducts(products, { q, company, hideAdded });
  // Matches the dealer already has, whether or not they are being hidden.
  const alreadyCount = filterProducts(products, { q, company, hideAdded: false }).filter(fullyAdded).length;
  const pages = Math.max(1, Math.ceil(matches.length / PER_PAGE));
  const shown = matches.slice((Math.min(page, pages) - 1) * PER_PAGE, Math.min(page, pages) * PER_PAGE);
  const selectable = matches.filter((p) => p.variants.some(canPick));
  const selectableIds = selectable.flatMap((p) => p.variants.filter(canPick).map((v) => v.variantId));
  const allPicked = selectableIds.length > 0 && selectableIds.every((id) => picked.has(id));
  const somePicked = !allPicked && selectableIds.some((id) => picked.has(id));

  // Escape closes only the preview while it is open. Both handlers stay stable so the dialogs keep focus.
  const previewOpen = useRef(false);
  previewOpen.current = preview !== null;
  // If some products were added before a failure, closing still refreshes the dealer's list.
  const finish = useRef(onClose);
  finish.current = added > 0 ? () => onDone(added) : onClose;
  const close = useCallback(() => { if (!previewOpen.current) finish.current(); }, []);
  const closePreview = useCallback(() => setPreview(null), []);

  /** Ticks every id, or unticks them all when they are already ticked. */
  const toggle = (ids: number[]) => setPicked((s) => {
    const n = new Set(s);
    const all = ids.every((id) => n.has(id));
    for (const id of ids) {
      if (all) n.delete(id);
      else n.add(id);
    }
    return n;
  });
  const rowClick = (e: MouseEvent, p: PickerProduct) => {
    if ((e.target as HTMLElement).closest("button, label, input")) return;
    const ids = p.variants.filter(canPick).map((v) => v.variantId);
    if (ids.length > 0) toggle(ids);
  };
  const assign = async () => {
    setBusy(true);
    setErr(null);
    const ids = [...picked];
    let total = added;
    try {
      for (let i = 0; i < ids.length; i += ASSIGN_BATCH) {
        const batch = ids.slice(i, i + ASSIGN_BATCH);
        total += (await adminDealers.assign(dealerId, batch)).assigned;
        setAdded(total);
        setPicked((s) => new Set([...s].filter((id) => !batch.includes(id))));
      }
      onDone(total);
    } catch (e) {
      setErr(`${total > 0 ? `${total} added, the rest are still selected. ` : ""}${e instanceof ApiError ? e.message : "Couldn't assign"}`);
      setBusy(false);
      already.reload();
    }
  };

  return (
    <>
      <Modal title="Add products to this dealer" onClose={close} wide>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_230px]">
            <div><label className={labelClass} htmlFor="pk-q">Search the master catalogue</label>
              <div className="relative">
                <input id="pk-q" ref={searchBox} autoFocus value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name, SKU or company" className={`${inputClass} pr-11`} />
                {q && (
                  <button type="button" aria-label="Clear search" title="Clear search" onClick={() => { setQ(""); setPage(1); searchBox.current?.focus(); }} className="absolute right-1.5 top-1/2 -translate-y-1/2 grid place-items-center w-8 h-8 rounded-full text-steel-500 hover:bg-steel-100 hover:text-ink">
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="pk-company">Company</label>
              <select id="pk-company" value={company} onChange={(e) => { setCompany(e.target.value); setPage(1); }} className={inputClass}>
                <option value="">All companies ({products.length})</option>
                {companies.map(([name, n]) => <option key={name} value={name}>{name === NO_COMPANY ? "No company listed" : name} ({n})</option>)}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={hideAdded} onChange={(e) => { setHideAdded(e.target.checked); setPage(1); }} /> Hide products already added to this dealer</label>
          {already.error && <ErrorState error={already.error} onRetry={already.reload} />}
          {catalogue.failed && <p role="alert" className="text-[13px] text-sale">Couldn't load the whole catalogue. <button type="button" onClick={catalogue.retry} className="underline font-semibold">Try again</button></p>}
          {!catalogue.done && products.length === 0 && <Loader label="Loading the catalogue…" className="py-10" />}
          {products.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={allPicked}
                  ref={(el) => { if (el) el.indeterminate = somePicked; }}
                  disabled={!catalogue.done || selectableIds.length === 0}
                  onChange={() => toggle(selectableIds)}
                />
                {selectable.length === 0 ? "Nothing to select" : `Select all ${selectable.length} product${selectable.length === 1 ? "" : "s"}`}
              </label>
              <span className="flex items-center gap-3 text-steel-500">
                {!catalogue.done && <span role="status" className="flex items-center gap-1.5"><Spinner /> Loaded {products.length} of {catalogue.total}</span>}
                {catalogue.done && <span>{matches.length} found{alreadyCount > 0 ? ` · ${alreadyCount} already added${hideAdded ? " (hidden)" : ""}` : ""}</span>}
                {picked.size > 0 && <button type="button" className="underline font-semibold text-ink" onClick={() => setPicked(new Set())}>Clear selection</button>}
              </span>
            </div>
          )}
          {catalogue.done && matches.length === 0 && !catalogue.failed && (
            <p className="text-[13px] text-steel-500">
              {hideAdded && alreadyCount > 0 ? (
                <>Nothing new matches. {alreadyCount} matching product{alreadyCount === 1 ? " is" : "s are"} already added to this dealer. <button type="button" className="underline font-semibold text-ink" onClick={() => setHideAdded(false)}>Show {alreadyCount === 1 ? "it" : "them"}</button></>
              ) : "No published products match."}
            </p>
          )}
          {shown.length > 0 && (
            <ul className="divide-y divide-line border border-line rounded-lg max-h-[38vh] overflow-y-auto">
              {shown.map((p) => {
                const pickable = p.variants.some(canPick);
                const ticked = p.variants.some((v) => picked.has(v.variantId));
                return (
                  <li key={p.templateId} onClick={(e) => rowClick(e, p)} className={`flex gap-3 p-3 select-none ${ticked ? "bg-sky-50" : pickable ? "hover:bg-steel-50" : ""} ${pickable ? "cursor-pointer" : ""}`}>
                    <button type="button" onClick={() => setPreview(p)} aria-label={`Preview ${p.name}`} className="shrink-0 self-start rounded border border-line overflow-hidden hover:border-ink"><Picture src={p.imageUrl} className="w-16 h-16" /></button>
                    <div className="flex-1 min-w-0">
                      <button type="button" onClick={() => setPreview(p)} title="Preview product" className="block text-left text-[13.5px] font-medium hover:underline cursor-pointer">{p.name}</button>
                      {p.company && <div className="text-[11px] font-semibold uppercase tracking-wide text-steel-500">{p.company}</div>}
                      <div className="mt-1.5 space-y-1">
                        {p.variants.map((v) => <VariantChoice key={v.variantId} variant={v} checked={picked.has(v.variantId)} onToggle={() => toggle([v.variantId])} />)}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex justify-between items-center text-[12.5px]"><span className="text-steel-500">Page {Math.min(page, pages)} of {pages}</span><span className="flex gap-2"><button type="button" className={btnOutline} disabled={page <= 1} onClick={() => setPage(Math.min(page, pages) - 1)}>Previous</button><button type="button" className={btnOutline} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></span></div>
          )}
          {err && <p role="alert" className="text-[13px] text-sale">{err}</p>}
          <div className="flex justify-end gap-2 pt-2"><button type="button" className={btnOutline} onClick={() => finish.current()}>Cancel</button><button type="button" className={btnPrimary} disabled={picked.size === 0 || busy} onClick={assign}>{busy && <Spinner />} {busy ? `Adding… ${added} done` : `Assign ${picked.size || ""} selected`}</button></div>
        </div>
      </Modal>
      {preview && <ProductPreview product={preview} picked={picked} onToggle={(id) => toggle([id])} onClose={closePreview} />}
    </>
  );
}

function VariantChoice({ variant: v, checked, onToggle }: { variant: Variant; checked: boolean; onToggle: () => void }) {
  return (
    <label className={`flex items-center gap-2 text-[12.5px] ${v.assigned ? "opacity-50" : canPick(v) ? "cursor-pointer" : ""}`}>
      <input type="checkbox" disabled={!canPick(v)} checked={checked} onChange={onToggle} />
      <span>{v.attributes.length ? v.attributes.map((a) => a.value).join(", ") : "Standard"}{v.sku ? ` · ${v.sku}` : ""}</span>
      <span className="text-steel-500">public {money(v.publicPricePaise)}</span>
      {v.assigned && <span className="text-emerald-700">already added</span>}
      {!v.purchasable && <span className="text-sale">unavailable</span>}
    </label>
  );
}

/** Larger look at one product. The gallery and description come from the same public catalogue the website uses. */
function ProductPreview({ product, picked, onToggle, onClose }: { product: PickerProduct; picked: Set<number>; onToggle: (variantId: number) => void; onClose: () => void }) {
  const detail = useCatalogDetail(product.templateId);
  const tags = [detail?.brand?.name, ...(detail?.categories ?? []).map((c) => c.name)].filter(Boolean);

  return (
    <Modal title="Product preview" onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-2">
        <Gallery detail={detail} fallback={product.imageUrl} />
        <div className="space-y-3">
          <h3 className="text-[16px] font-semibold leading-snug">{product.name}</h3>
          {product.sku && <p className="text-[12.5px] text-steel-500">SKU {product.sku}</p>}
          {tags.length > 0 && <p className="text-[12.5px] text-steel-500">{tags.join(" · ")}</p>}
          <div className="space-y-1.5">{product.variants.map((v) => <VariantChoice key={v.variantId} variant={v} checked={picked.has(v.variantId)} onToggle={() => onToggle(v.variantId)} />)}</div>
          {detail === undefined && <Loader label="Loading details…" />}
          {detail === null && <p className="text-[13px] text-steel-500">More details couldn't be loaded.</p>}
          {detail?.description && <p className="text-[13px] leading-relaxed whitespace-pre-line">{detail.description}</p>}
          {detail?.fitment && detail.fitment.length > 0 && <p className="text-[12.5px] text-steel-700">Fits: {detail.fitment.map((f) => f.label).join(", ")}</p>}
        </div>
      </div>
      <div className="flex justify-end pt-4"><button type="button" className={btnPrimary} onClick={onClose}>Back to list</button></div>
    </Modal>
  );
}
