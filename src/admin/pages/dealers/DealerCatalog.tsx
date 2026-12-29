import { Fragment, useEffect, useMemo, useState, type MouseEvent } from "react";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { Copy, Eye, FileDown, FileUp, History, Pencil, Plus, Tags, Trash2, UploadCloud, X } from "lucide-react";
import { rupeesToPaise } from "../../../../supabase/functions/_shared/dealer/pricing";
import { ApiError } from "../../../dealer/lib/transport";
import { btnDanger, btnOutline, btnPrimary, EmptyState, ErrorState, inputClass, labelClass, money, PageLoading, Spinner, staleList, useApi } from "../../../dealer/ui";
import { adminDealers, type GridRow, type GridState, type ImportEdit, type ImportRow, type TaxBasis } from "./adminDealerApi";
import { draftOf, ImportRowEditor } from "./ImportRowEditor";
import { useDealerDetail } from "./DealerDetail";
import { adminInput, fromDateInput, Modal, toDateInput, toSheetDate } from "./dealerAdminUi";
import { PickerModal } from "./ProductPicker";
import { ProductDialog, useProductImages } from "./GridProduct";
import { Picture } from "./ProductGallery";
import { PreviewModal } from "./DealerPreview";
import { PriceInput } from "./PriceInput";
import { PriceHistory } from "./PriceHistory";
import { BulkPricingModal } from "./BulkPricing";
import { BulkEditDialog, BulkEditModal, type BulkEditResult, type BulkValues } from "./BulkEditModal";
import type { BulkPlan } from "./bulkEdit";
import { MoqField } from "./MoqField";
import { buildPriceSheet, readPriceSheet } from "./priceSheet";
import { allAssigned } from "./masterCatalogue";
import { DealerChoiceList, productCount } from "./DealerChoiceList";
import { phoneButton } from "../../components/phone";

interface Edit {
  price: string;
  basis: TaxBasis;
  from: string;
  to: string;
}

const STATE_BADGE: Record<GridState, { label: string; cls: string }> = {
  ok: { label: "Priced", cls: "bg-emerald-100 text-emerald-800" },
  missing_price: { label: "Missing price", cls: "bg-sale/10 text-sale" },
  draft_only: { label: "Draft only", cls: "bg-amber-100 text-amber-800" },
  draft_pending: { label: "Change pending", cls: "bg-sky-100 text-sky-800" },
  expiring: { label: "Expiring soon", cls: "bg-orange-100 text-orange-800" },
};

function baseline(row: GridRow): Edit {
  const p = row.draftPrice ?? row.activePrice;
  return { price: p ? (p.pricePaise / 100).toFixed(2) : "", basis: p?.taxBasis ?? "exclusive", from: toDateInput(p?.startsAt ?? null), to: toDateInput(p?.endsAt ?? null) };
}

function sameEdit(a: Edit, b: Edit): boolean {
  return Number(a.price || 0) === Number(b.price || 0) && a.basis === b.basis && a.from === b.from && a.to === b.to;
}

const GRID_PAGE_SIZE = 50;
/** Rows asked for at once; also the most the server sends. */
const GRID_BLOCK = 100;

export default function DealerCatalog() {
  const { detail, reload: reloadDetail } = useDealerDetail();
  const dealerId = detail.dealer.id;
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [edits, setEdits] = useState<Map<number, Edit>>(new Map());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [modal, setModal] = useState<null | "pick" | "import" | "copy" | "preview" | "bulk" | "bulkEdit" | "remove" | "publish">(null);
  const [historyFor, setHistoryFor] = useState<GridRow | null>(null);
  const [productFor, setProductFor] = useState<GridRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  // Saves on its own (not part of the price drafts): whether this dealer also sees the public reference price.
  const [showPublic, setShowPublic] = useState(detail.branding?.show_public_price ?? false);
  const [publicBusy, setPublicBusy] = useState(false);
  const togglePublic = async (next: boolean) => {
    setShowPublic(next);
    setPublicBusy(true);
    try {
      await adminDealers.branding({ id: dealerId, showPublicPrice: next });
      setNotice({ ok: true, text: next ? "This dealer now sees the public reference price." : "This dealer now sees only their contract price." });
      reloadDetail();
    } catch (err) {
      setShowPublic(!next);
      fail(err);
    } finally {
      setPublicBusy(false);
    }
  };

  useEffect(() => {
    if (q === debouncedQ) return;
    const t = setTimeout(() => {
      setDebouncedQ(q);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [q, debouncedQ]);

  const { block, rowsOnPage } = blockFor(page, GRID_PAGE_SIZE, GRID_BLOCK);
  const query = { dealerId, filter, q: debouncedQ || undefined, page: block, pageSize: GRID_BLOCK };
  const deps = [dealerId, filter, debouncedQ, block, tick];
  // The table comes straight from our database; Odoo's public price and availability fill in afterwards.
  const { data, error, loading, reload } = useApi(() => adminDealers.catalog({ ...query, live: false }), deps);
  const live = useApi(() => adminDealers.catalog(query), deps);
  const totalPages = data ? pagesFor(data.total, GRID_PAGE_SIZE) : 1;
  usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage });
  // Faded only while another filter, search or block of pages loads, not when a saved row is read again.
  const asked = JSON.stringify([filter, debouncedQ, block]);
  const [shownFor, setShownFor] = useState(asked);
  useEffect(() => {
    setShownFor(asked);
    // Only when an answer arrives: it always belongs to the filter chosen last.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const changing = loading && shownFor !== asked;
  const refresh = () => {
    setTick((t) => t + 1);
    reloadDetail();
  };
  const fail = (err: unknown) => setNotice({ ok: false, text: err instanceof ApiError ? err.message : "Something went wrong" });

  // An error about the old value must not outlive the correction.
  const clearError = () => setNotice((n) => (n && !n.ok ? null : n));
  const setEdit = (row: GridRow, next: Edit) => {
    clearError();
    setEdits((m) => {
      const copy = new Map(m);
      if (sameEdit(next, baseline(row))) copy.delete(row.variantId);
      else copy.set(row.variantId, next);
      return copy;
    });
  };

  const liveById = new Map((live.data?.rows ?? []).map((r) => [r.variantId, r]));
  const rows = rowsOnPage(data?.rows ?? []).map((r) => {
    const odoo = liveById.get(r.variantId);
    return odoo ? { ...r, publicPricePaise: odoo.publicPricePaise, availableInOdoo: odoo.availableInOdoo } : r;
  });
  const images = useProductImages(rows.map((r) => r.templateId));
  const draftCount = detail.stats.draftPrices;

  const saveDrafts = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const items = [...edits].map(([variantId, e]) => {
        const rupees = Number(e.price.replace(/,/g, ""));
        if (!Number.isFinite(rupees) || rupees <= 0) throw new ApiError("VALIDATION", `Enter a valid price for ${rows.find((r) => r.variantId === variantId)?.name ?? variantId}`);
        return { variantId, pricePaise: rupeesToPaise(rupees), taxBasis: e.basis, startsAt: fromDateInput(e.from), endsAt: fromDateInput(e.to) };
      });
      for (let i = 0; i < items.length; i += 500) await adminDealers.saveDrafts(dealerId, items.slice(i, i + 500));
      setNotice({ ok: true, text: `${edits.size} draft price${edits.size === 1 ? "" : "s"} saved. They go live when you publish.` });
      setEdits(new Map());
      refresh();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await adminDealers.publish(dealerId);
      setNotice({ ok: true, text: `Published ${res.published} price${res.published === 1 ? "" : "s"}${res.expired ? `, replacing ${res.expired} previous` : ""}. Future carts use them immediately; placed orders keep their original prices.` });
      setModal(null);
      refresh();
    } catch (err) {
      setModal(null);
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const changeAccess = async (row: GridRow, patch: Record<string, unknown>) => {
    clearError();
    try {
      await adminDealers.updateAccess({ dealerId, variantId: row.variantId, ...patch });
      refresh();
    } catch (err) {
      fail(err);
    }
  };

  const bulkRemove = async () => {
    setBusy(true);
    try {
      await adminDealers.unassign(dealerId, [...selected]);
      setSelected(new Set());
      setModal(null);
      refresh();
    } catch (err) {
      setModal(null);
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const discardSelected = async () => {
    try {
      await adminDealers.discardDraft(dealerId, [...selected]);
      setEdits(new Map());
      setSelected(new Set());
      refresh();
    } catch (err) {
      fail(err);
    }
  };

  /** Pasting several lines (e.g. a column copied from Excel) into a price cell fills that cell and the rows below it. */
  const pastePrices = (startIndex: number, text: string) => {
    const values = text.split(/\r?\n/).map((l) => l.split("\t")[0].replace(/[₹,\s]/g, "")).filter((v, i, arr) => v !== "" || i < arr.length - 1);
    let applied = 0;
    values.forEach((v, i) => {
      const row = rows[startIndex + i];
      if (!row || !Number.isFinite(Number(v)) || Number(v) <= 0) return;
      setEdit(row, { ...(edits.get(row.variantId) ?? baseline(row)), price: Number(v).toFixed(2) });
      applied += 1;
    });
    setNotice({ ok: applied > 0, text: applied > 0 ? `Pasted ${applied} price${applied === 1 ? "" : "s"}. Review them, then Save draft.` : "Nothing valid to paste — copy a column of numbers." });
  };

  /** What a row's price box shows now (unsaved edit, else draft, else live), in paise. */
  const priceOf = (row: GridRow): number | null => {
    const rupees = Number((edits.get(row.variantId) ?? baseline(row)).price.replace(/,/g, ""));
    return Number.isFinite(rupees) && rupees > 0 ? rupeesToPaise(rupees) : null;
  };
  const fillPrices = (changes: { row: GridRow; pricePaise: number }[]) => {
    for (const { row, pricePaise } of changes) setEdit(row, { ...(edits.get(row.variantId) ?? baseline(row)), price: (pricePaise / 100).toFixed(2) });
    setModal(null);
    setSelected(new Set());
    setNotice({ ok: true, text: `${changes.length} new price${changes.length === 1 ? "" : "s"} filled in. Check the Dealer price boxes, then Save draft and Publish.` });
  };

  /** After "Edit selected": the price, tax and date changes become unsaved edits; MOQ / visibility are already live. */
  const applyBulkEdit = (res: BulkEditResult) => {
    for (const { row, edit } of res.edits) setEdit(row, edit);
    setModal(null);
    setSelected(new Set());
    const skipped = res.skipped.noPrice + res.skipped.zeroPrice + res.skipped.badDates;
    const parts = [
      res.edits.length > 0 ? `${res.edits.length} product${res.edits.length === 1 ? "" : "s"} changed in the grid. Check them, then Save draft and Publish` : "",
      res.access ? `MOQ / Visible applied to ${res.access.updated} product${res.access.updated === 1 ? "" : "s"} (live now)${res.access.unchanged ? `, ${res.access.unchanged} already matched` : ""}` : "",
      skipped > 0 ? `${skipped} skipped (${[res.skipped.noPrice && `${res.skipped.noPrice} with no price`, res.skipped.zeroPrice && `${res.skipped.zeroPrice} price would reach zero`, res.skipped.badDates && `${res.skipped.badDates} Until not after From`].filter(Boolean).join(", ")})` : "",
    ].filter(Boolean);
    setNotice({ ok: true, text: `${parts.join(". ") || "Nothing needed changing"}.` });
    if (res.access) refresh();
  };

  /** Ticks every product matching the search and filter, across all pages. */
  const [selectingAll, setSelectingAll] = useState(false);
  const selectAllMatching = async () => {
    setSelectingAll(true);
    try {
      const all = await allAssigned(dealerId, { filter, q: debouncedQ || undefined });
      setSelected(new Set(all.map((r) => r.variantId)));
    } catch (err) {
      fail(err);
    } finally {
      setSelectingAll(false);
    }
  };

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.variantId));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.variantId)));
  const toggle = (id: number) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  return (
    <div className="pb-24">
      <label className="mb-4 flex items-start gap-2 text-[13px]">
        <input type="checkbox" className="mt-1" checked={showPublic} disabled={publicBusy} onChange={(e) => togglePublic(e.target.checked)} />
        <span>Show the public reference price to this dealer<br /><span className="text-steel-500 text-[12px]">Off by default: dealers normally see only their contract price. Saves as soon as you tick it.</span></span>
      </label>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <label className="sr-only" htmlFor="cg-q">Search assigned products</label>
        <input id="cg-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products or SKU" className={`${adminInput} w-52 max-sm:w-full`} />
        <label className="sr-only" htmlFor="cg-f">Filter</label>
        <select id="cg-f" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className={`${adminInput} max-sm:w-full`}>
          <option value="all">All assigned</option>
          <option value="missing_price">Missing price</option>
          <option value="expiring">Expiring deals</option>
          <option value="drafts">Has draft changes</option>
        </select>
        <div className="flex flex-wrap gap-2 ml-auto max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:[&>button]:!px-2">
          <button type="button" className={btnPrimary} onClick={() => setModal("pick")}><Plus className="w-4 h-4" aria-hidden /> Add products</button>
          <button type="button" className={btnOutline} onClick={() => setModal("bulk")}><Tags className="w-4 h-4" aria-hidden /> Bulk pricing</button>
          <button type="button" className={btnOutline} onClick={() => setModal("import")}><FileUp className="w-4 h-4" aria-hidden /> Import CSV</button>
          <button type="button" className={btnOutline} onClick={() => setModal("preview")}><Eye className="w-4 h-4" aria-hidden /> Preview as dealer</button>
          <button type="button" className={`${btnOutline} !px-3`} onClick={() => setModal("copy")} title="Copy products and prices from another dealer" aria-label="Copy from dealer"><Copy className="w-4 h-4" aria-hidden /> Copy</button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 bg-steel-50 border border-line rounded-lg px-3 py-2 text-[13px]">
          <strong>{selected.size} selected</strong>
          <button type="button" className={btnPrimary} onClick={() => setModal("bulkEdit")}><Pencil className="w-4 h-4" aria-hidden /> Edit selected</button>
          <button type="button" className={btnOutline} onClick={() => setModal("bulk")}>Bulk pricing</button>
          <button type="button" className={btnOutline} onClick={discardSelected}>Discard drafts</button>
          <button type="button" className={btnDanger} onClick={() => setModal("remove")}><Trash2 className="w-4 h-4" aria-hidden /> Remove from dealer</button>
          {data && data.total > rows.length && allSelected && selected.size < data.total && (
            <span className="ml-auto flex flex-wrap items-center gap-2 text-steel-700">All {rows.length} on this page are selected.
              <button type="button" className={`font-medium underline hover:text-ink disabled:opacity-50 ${phoneButton}`} disabled={selectingAll} onClick={selectAllMatching}>{selectingAll ? "Selecting…" : `Select all ${data.total.toLocaleString("en-IN")} matching`}</button>
            </span>
          )}
          {data && selected.size >= data.total && data.total > rows.length && <span className="ml-auto text-steel-700">All {data.total.toLocaleString("en-IN")} matching products are selected.</span>}
        </div>
      )}
      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`mb-3 flex items-start gap-3 text-[13px] rounded px-3 py-2 border ${notice.ok ? "text-emerald-800 bg-emerald-50 border-emerald-200" : "text-sale bg-sale/5 border-sale/30"}`}>
          <span className="flex-1">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="shrink-0 rounded p-0.5 hover:bg-black/5"><X className="w-4 h-4" aria-hidden /></button>
        </div>
      )}

      {loading && !data && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && rows.length === 0 && (
        filter === "all" && !debouncedQ ? (
          <EmptyState title="No products assigned" action={<button type="button" className={btnPrimary} onClick={() => setModal("pick")}>Add products</button>}>Dealers see nothing until you assign products. Nothing is ever assigned automatically.</EmptyState>
        ) : <EmptyState title="No matching products" />
      )}
      {data && rows.length > 0 && (
        <>
          {/* Related fields are stacked in one column so the table always fits; below 1480px each row becomes a card. */}
          <ul className="flex flex-wrap gap-x-6 gap-y-1 mb-2 text-[12px] text-steel-500">
            <li className="flex items-center gap-1.5"><History className="w-3.5 h-3.5 shrink-0" aria-hidden /><span><strong className="text-ink">Price history</strong> — every earlier price, and restore any of them.</span></li>
          </ul>
          <label className="min-[1480px]:hidden flex items-center gap-2 mb-2 text-[12.5px]"><input type="checkbox" checked={allSelected} onChange={toggleAll} /> Select all</label>
          <Pager className="mb-2" page={page} totalPages={totalPages} onPage={setPage} summary={`${data.total} products · page ${page} of ${totalPages}`} />
          <div className={`bg-white border border-line rounded-lg ${staleList(changing)}`} aria-busy={changing}>
            <table className="w-full text-[12.5px] max-[1479px]:block">
              <thead className="max-[1479px]:hidden text-left text-[11px] uppercase tracking-wide text-steel-500 border-b border-line">
                <tr>
                  <th className="p-2 w-8"><input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" /></th>
                  <th className="p-2 font-medium w-full">Product / Variant</th><th className="p-2 font-medium text-right whitespace-nowrap">Public ref.</th>
                  <th className="p-2 font-medium whitespace-nowrap">Dealer price (₹)</th><th className="p-2 font-medium">Valid</th>
                  <th className="p-2 font-medium">MOQ</th><th className="p-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line max-[1479px]:block">
                {rows.map((row, index) => (
                  <GridLine key={row.variantId} row={row} image={images.get(row.templateId) ?? null} onOpen={() => setProductFor(row)} onPaste={(text) => pastePrices(index, text)} edit={edits.get(row.variantId)} selected={selected.has(row.variantId)} onSelect={() => toggle(row.variantId)} onEdit={(e) => setEdit(row, e)} onAccess={(patch) => changeAccess(row, patch)} onHistory={() => setHistoryFor(row)} />
                ))}
              </tbody>
            </table>
          </div>
          <Pager className="mt-4" page={page} totalPages={totalPages} onPage={setPage} summary={`${data.total} products · page ${page} of ${totalPages}`} />
        </>
      )}

      <div className={`fixed bottom-0 inset-x-0 lg:left-64 z-30 bg-white/95 backdrop-blur border-t border-line px-6 max-sm:px-3 py-3 max-sm:py-2 flex flex-wrap items-center justify-between gap-3 max-sm:gap-2`} role="region" aria-label="Pricing actions">
        <span className="text-[13px] text-steel-700">
          {edits.size > 0 ? <strong>{edits.size} unsaved change{edits.size === 1 ? "" : "s"}</strong> : "No unsaved changes"} · {draftCount} draft price{draftCount === 1 ? "" : "s"} waiting to publish
        </span>
        <div className="flex gap-2 max-sm:w-full max-sm:gap-1.5 max-sm:[&>button]:flex-auto max-sm:[&>button]:whitespace-nowrap max-sm:[&>button]:!px-2">
          <button type="button" className={btnOutline} disabled={edits.size === 0 || busy} onClick={() => setEdits(new Map())}>Discard edits</button>
          <button type="button" className={btnOutline} disabled={edits.size === 0 || busy} onClick={saveDrafts}>{busy && <Spinner />} Save draft</button>
          <button type="button" className={btnPrimary} disabled={draftCount === 0 || edits.size > 0 || busy} onClick={() => setModal("publish")} title={edits.size > 0 ? "Save your edits first" : undefined}>Publish changes</button>
        </div>
      </div>

      {modal === "pick" && <PickerModal dealerId={dealerId} onClose={() => setModal(null)} onDone={(n) => { setModal(null); setNotice({ ok: true, text: `${n} product${n === 1 ? "" : "s"} assigned. Set a price for each, then publish.` }); refresh(); }} />}
      {modal === "import" && <ImportModal dealerId={dealerId} onClose={() => setModal(null)} onDone={(text) => { setModal(null); setNotice({ ok: true, text }); refresh(); }} />}
      {modal === "copy" && <CopyModal dealerId={dealerId} onClose={() => setModal(null)} onDone={(text) => { setModal(null); setNotice({ ok: true, text }); refresh(); }} />}
      {modal === "preview" && <PreviewModal dealerId={dealerId} email={detail.dealer.contact_email} onClose={() => setModal(null)} />}
      {modal === "bulk" && <BulkPricingModal dealerId={dealerId} initial={[...selected]} priceOf={priceOf} onClose={() => setModal(null)} onApply={fillPrices} />}
      {modal === "bulkEdit" && <BulkEditModal dealerId={dealerId} selected={[...selected]} current={(row) => edits.get(row.variantId) ?? baseline(row)} onClose={() => setModal(null)} onApply={applyBulkEdit} />}
      {modal === "remove" && (
        <Modal title="Remove from this dealer?" onClose={() => setModal(null)}>
          <p className="text-[13.5px] mb-4">{selected.size} product{selected.size === 1 ? "" : "s"} will disappear from {detail.dealer.display_name}'s catalogue and any carts immediately. Published price history is kept.</p>
          <div className="flex justify-end gap-2"><button type="button" className={btnOutline} onClick={() => setModal(null)}>Cancel</button><button type="button" className={btnDanger} disabled={busy} onClick={bulkRemove}>{busy && <Spinner />} Remove</button></div>
        </Modal>
      )}
      {modal === "publish" && (
        <Modal title="Publish price changes?" onClose={() => setModal(null)}>
          <p className="text-[13.5px] mb-4">{draftCount} draft price{draftCount === 1 ? "" : "s"} will go live for {detail.dealer.display_name}. Open carts are re-priced and flagged for the dealer to confirm; orders already placed are never changed.</p>
          <div className="flex justify-end gap-2"><button type="button" className={btnOutline} onClick={() => setModal(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={busy} onClick={publish}>{busy && <Spinner />} Publish</button></div>
        </Modal>
      )}
      {productFor && <ProductDialog row={productFor} image={images.get(productFor.templateId) ?? null} onClose={() => setProductFor(null)} />}
      {historyFor && <HistoryModal dealerId={dealerId} row={historyFor} onClose={() => setHistoryFor(null)} onRestored={() => { setHistoryFor(null); setNotice({ ok: true, text: "Previous price restored as a new, audited price." }); refresh(); }} />}
    </div>
  );
}

const toolButton = "inline-flex items-center gap-1.5 h-9 px-2 border border-line rounded-md bg-white text-[12px] font-medium whitespace-nowrap hover:border-ink hover:bg-steel-50";

export function GridLine({ row, image, onOpen, edit, selected, onSelect, onEdit, onAccess, onHistory, onPaste }: { image: string | null; onOpen: () => void; onPaste: (text: string) => void; row: GridRow; edit: Edit | undefined; selected: boolean; onSelect: () => void; onEdit: (e: Edit) => void; onAccess: (patch: Record<string, unknown>) => void; onHistory: () => void }) {
  const current = edit ?? baseline(row);
  const badge = STATE_BADGE[row.state];
  // Clicking the row's empty space ticks it; the boxes, buttons and links keep doing their own job.
  const onRowClick = (e: MouseEvent<HTMLTableRowElement>) => {
    if ((e.target as HTMLElement).closest("input, select, textarea, button, a, label")) return;
    if (window.getSelection()?.toString()) return; // the admin is selecting text to copy
    onSelect();
  };
  return (
    <tr onClick={onRowClick} className={`cursor-pointer max-[1479px]:flex max-[1479px]:flex-wrap max-[1479px]:items-start max-[1479px]:gap-x-5 max-[1479px]:gap-y-3 max-[1479px]:p-3 ${edit ? "bg-amber-50/50" : selected ? "bg-steel-50" : ""} ${row.isVisible ? "" : "opacity-60"}`}>
      <td className="min-[1480px]:p-2"><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${row.name}`} /></td>
      <td className="min-[1480px]:p-2 min-[1480px]:w-full min-[1480px]:max-w-0 max-[1479px]:basis-[calc(100%-3rem)]">
        <div className="flex items-start gap-2.5">
          <button type="button" onClick={onOpen} aria-label={`View ${row.name}`} className="shrink-0 rounded border border-line overflow-hidden hover:border-ink"><Picture key={image} src={image} className="w-14 h-14" /></button>
          <div className="min-w-0 flex-1"><button type="button" onClick={onOpen} title={row.name} className="block max-w-full text-left font-medium leading-snug hover:underline sm:truncate">{row.name}</button><div className="text-[11px] text-steel-500">{row.sku ? `SKU ${row.sku}` : `#${row.variantId}`}{row.availableInOdoo === false && <span className="text-sale"> · unavailable in Odoo</span>}</div></div>
        </div>
      </td>
      <td className="min-[1480px]:p-2 min-[1480px]:text-right price text-steel-700 whitespace-nowrap"><span className="min-[1480px]:hidden block text-[11px] text-steel-500">Public ref.</span>{row.publicPricePaise !== null ? money(row.publicPricePaise) : "—"}</td>
      <td className="min-[1480px]:p-2">
        <label className="sr-only" htmlFor={`price-${row.variantId}`}>Dealer price for {row.name}</label>
        <span className="min-[1480px]:hidden block text-[11px] text-steel-500">Dealer price (₹)</span>
        <PriceInput id={`price-${row.variantId}`} value={current.price} placeholder="Not set" onChange={(price) => onEdit({ ...current, price })} onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/[\r\n]\s*\S/.test(t.trim() ? t : "") ) { e.preventDefault(); onPaste(t); } }} className={`${adminInput} !w-[7.5rem] block text-right price`} />
        <label className="sr-only" htmlFor={`basis-${row.variantId}`}>Tax basis</label>
        <select id={`basis-${row.variantId}`} value={current.basis} onChange={(e) => onEdit({ ...current, basis: e.target.value as TaxBasis })} className={`${adminInput} !w-[7.5rem] block mt-1`}><option value="exclusive">excl. tax</option><option value="inclusive">incl. tax</option></select>
        {row.draftPrice && row.activePrice && !edit && <div className="text-[11px] text-steel-500 mt-0.5">live {money(row.activePrice.pricePaise)}</div>}
      </td>
      <td className="min-[1480px]:p-2">
        <label className="flex items-center gap-1.5"><span className="w-8 shrink-0 text-[11px] text-steel-500">From</span><input type="date" aria-label={`Valid from, ${row.name}`} value={current.from} onChange={(e) => onEdit({ ...current, from: e.target.value })} className={`${adminInput} !w-36`} /></label>
        <label className="flex items-center gap-1.5 mt-1"><span className="w-8 shrink-0 text-[11px] text-steel-500">Until</span><input type="date" aria-label={`Valid until, ${row.name}`} value={current.to} onChange={(e) => onEdit({ ...current, to: e.target.value })} className={`${adminInput} !w-36`} /></label>
      </td>
      <td className="min-[1480px]:p-2">
        <MoqField name={row.name} minQty={row.minQty} onSave={onAccess} />
      </td>
      <td className="min-[1480px]:p-2">
        <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${badge.cls}`}>{badge.label}</span>
        <label className="flex items-center gap-1.5 mt-1.5 text-[11.5px] text-steel-700"><input type="checkbox" checked={row.isVisible} onChange={(e) => onAccess({ isVisible: e.target.checked })} /> Visible</label>
        <button type="button" onClick={onHistory} title="See earlier prices and restore one" aria-label={`Price history for ${row.name}`} className={`${toolButton} mt-1.5`}>
          <History className="w-4 h-4 shrink-0 text-steel-500" aria-hidden /> Price history
        </button>
      </td>
    </tr>
  );
}

// -------------------------------------------------------------------------------------------------
// Modals
// -------------------------------------------------------------------------------------------------

const CSV_EXAMPLE = "sku,price,tax,moq,start,end,note\nMAT-BAL-BLK,3800,exclusive,1,,,Diwali deal\n";

/** Every product of this dealer, as an Excel file with the price grid's columns. */
async function downloadPriceTemplate(dealerId: string) {
  const rows: GridRow[] = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const res = await adminDealers.catalog({ dealerId, page, pageSize: 200 });
    rows.push(...res.rows);
    pages = res.totalPages;
  }
  const url = URL.createObjectURL(new Blob([buildPriceSheet(rows) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "dealer-prices-template.xlsx" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** How many rows of the import preview are drawn at once. */
const SHOWN_ROWS = 200;

/** The preview's columns: the Excel template's, in its order (see priceSheet.ts), then what the import will do. */
const IMPORT_COLUMNS: { name: string; width: string; right?: boolean }[] = [
  { name: "", width: "3%" }, // the tick boxes
  { name: "ID", width: "6%" },
  { name: "Product / Variant", width: "21%" },
  { name: "SKU", width: "9%" },
  { name: "Public ref. (₹)", width: "9%", right: true },
  { name: "Dealer price (₹)", width: "10%", right: true },
  { name: "Tax", width: "7%" },
  { name: "From", width: "8%" },
  { name: "Until", width: "8%" },
  { name: "MOQ", width: "5%", right: true },
  { name: "Result", width: "14%" },
];

export function ImportModal({ dealerId, onClose, onDone }: { dealerId: string; onClose: () => void; onDone: (text: string) => void }) {
  const [csv, setCsv] = useState("");
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [skipInvalid, setSkipInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  // A chosen file is not poured into the text box: thousands of rows make it crawl.
  const [file, setFile] = useState<{ name: string; rows: number } | null>(null);
  // Changes made in the preview, by file line. They go to the server with the file and are checked there.
  const [edits, setEdits] = useState<Map<number, ImportEdit>>(new Map());
  const [editing, setEditing] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  // Rows ticked for "Edit selected" (by file line), and what the last bulk edit did.
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkNote, setBulkNote] = useState<string | null>(null);

  const download = async () => {
    setPreparing(true);
    setErr(null);
    try {
      await downloadPriceTemplate(dealerId);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't prepare the template");
    } finally {
      setPreparing(false);
    }
  };

  /** Asks the server for the preview with `next` laid over the file; throws if the server refuses. */
  const loadPreview = async (next: Map<number, ImportEdit>) => {
    const res = await adminDealers.importPreview(dealerId, csv, [...next.values()]);
    setFatal(res.fatal);
    setRows(res.rows);
    setEdits(next);
    setEditing(null);
  };
  /** The Preview button, and what follows a single-row edit or undo (`next` = the edits to apply; none for a fresh preview). */
  const preview = async (next: Map<number, ImportEdit> = new Map(), keepRows = false) => {
    setBusy(true);
    setErr(null);
    if (!keepRows) setRows(null);
    try {
      await loadPreview(next);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't read the file");
    } finally {
      setBusy(false);
    }
  };
  // A row's own editor does not show Visible, so keep what Edit selected set.
  const saveEdit = (edit: ImportEdit) => preview(new Map(edits).set(edit.line, { ...edit, visible: edits.get(edit.line)?.visible }), true);
  const undoEdit = (line: number) => {
    const next = new Map(edits);
    next.delete(line);
    return preview(next, true);
  };
  const resetPreview = () => {
    setRows(null);
    setEdits(new Map());
    setEditing(null);
    setQuery("");
    setPicked(new Set());
    setBulkNote(null);
  };
  const commit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDealers.importCommit(dealerId, csv, skipInvalid, [...edits.values()]);
      onDone(`Imported: ${res.drafted} draft price${res.drafted === 1 ? "" : "s"}, ${res.assigned} newly assigned${res.updated ? `, ${res.updated} MOQ/visibility change${res.updated === 1 ? "" : "s"} (live now)` : ""}${res.skipped ? `, ${res.skipped} row${res.skipped === 1 ? "" : "s"} skipped` : ""}. Review, then publish.`);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Import failed");
      setBusy(false);
    }
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    resetPreview();
    const excel = /\.xlsx$/i.test(f.name);
    if (f.size > (excel ? 10_000_000 : 5_000_000)) return setErr(`File is too large (limit ${excel ? 10 : 5} MB)`);
    try {
      const text = excel ? await readPriceSheet(await f.arrayBuffer()) : await f.text();
      setCsv(text);
      setFile({ name: f.name, rows: Math.max(0, text.split(/\r?\n/).filter((line) => line.trim()).length - 1) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't read the file");
    }
  };
  const errorCount = rows?.filter((r) => r.status === "error").length ?? 0;
  // Rows that still say what the grid says are counted, not listed or imported.
  const unchanged = rows?.filter((r) => r.status !== "error" && r.action === "unchanged").length ?? 0;
  const okCount = (rows?.length ?? 0) - errorCount - unchanged;
  const allListed = rows?.filter((r) => r.action !== "unchanged" || r.status === "error") ?? [];
  const q = query.trim().toLowerCase();
  const listed = q ? allListed.filter((r) => `${r.line} ${r.sku} #${r.variantId ?? ""} ${r.productName ?? ""}`.toLowerCase().includes(q)) : allListed;
  // A long list is only partly drawn (errors first), so a big file doesn't freeze the page.
  const shown = listed.length > SHOWN_ROWS ? [...listed.filter((r) => r.status === "error"), ...listed.filter((r) => r.status !== "error")].slice(0, SHOWN_ROWS) : listed;

  // Only rows that name a known product can be ticked and edited. "Select all" takes every such row in the
  // list (after the search), not just the 200 drawn.
  const selectable = listed.filter((r) => r.productName !== null);
  const allPicked = selectable.length > 0 && selectable.every((r) => picked.has(r.line));
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(selectable.map((r) => r.line)));
  const toggleRow = (line: number) =>
    setPicked((s) => {
      const copy = new Set(s);
      if (copy.has(line)) copy.delete(line);
      else copy.add(line);
      return copy;
    });
  const pickedRows = (rows ?? []).filter((r) => picked.has(r.line));
  const onRowClick = (e: MouseEvent<HTMLTableRowElement>, r: ImportRow) => {
    if (r.productName === null || (e.target as HTMLElement).closest("input, select, textarea, button, a, label")) return;
    if (window.getSelection()?.toString()) return; // selecting text to copy
    toggleRow(r.line);
  };

  /** Edit selected: every ticked row gets the same values as an edit (like a row's own editor), then one fresh preview. */
  const applyBulk = async (plan: BulkPlan<ImportRow>, values: BulkValues) => {
    const planned = new Map(plan.edits.map((x) => [x.row.line, x.edit]));
    const next = new Map(edits);
    let touched = 0;
    for (const r of pickedRows) {
      const g = planned.get(r.line);
      if (!g && values.moq === null && values.visible === null) continue;
      const base = draftOf(r);
      next.set(r.line, {
        line: r.line,
        price: g?.price ?? base.price,
        tax: g?.basis ?? base.tax,
        from: g?.from ?? base.from,
        until: g?.to ?? base.until,
        moq: values.moq !== null ? String(values.moq) : base.moq,
        visible: values.visible !== null ? (values.visible ? "yes" : "no") : edits.get(r.line)?.visible,
      });
      touched += 1;
    }
    await loadPreview(next);
    const skipped = plan.skipped.noPrice + plan.skipped.zeroPrice + plan.skipped.badDates;
    const why = [plan.skipped.noPrice && `${plan.skipped.noPrice} with no price`, plan.skipped.zeroPrice && `${plan.skipped.zeroPrice} price would reach zero`, plan.skipped.badDates && `${plan.skipped.badDates} Until not after From`].filter(Boolean).join(", ");
    setBulkNote(`${touched} row${touched === 1 ? "" : "s"} edited${skipped > 0 ? `. ${skipped} price/date change${skipped === 1 ? "" : "s"} skipped (${why})` : ""}. Nothing is saved until you import.`);
    setPicked(new Set());
    setBulkOpen(false);
  };
  const currentBoxes = (r: ImportRow) => {
    const d = draftOf(r);
    return { price: d.price, basis: d.tax, from: d.from, to: d.until };
  };

  return (
    <>
    <Modal title="Import prices" onClose={onClose} size="xl">
      <div className="space-y-3">
        <p className="text-[12.5px] text-steel-500">Download the Excel template (your products, with the price list's columns), change what you need, save, and choose the file here. Prices and dates become <strong>drafts</strong> until you publish; MOQ applies as soon as you import.</p>
        <button type="button" className={btnOutline} disabled={preparing} onClick={download}>{preparing ? <Spinner /> : <FileDown className="w-4 h-4" aria-hidden />} Download template</button>
        <div className="flex items-center gap-3"><label className={`${btnOutline} cursor-pointer`}><UploadCloud className="w-4 h-4" aria-hidden /> Choose file<input type="file" accept=".xlsx,.csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} /></label><span className="text-[12.5px] text-steel-500">Excel or CSV, or paste rows below</span></div>
        {file ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-[13px]">
            <span className="min-w-0 truncate"><strong>{file.name}</strong> <span className="text-steel-500">· {file.rows.toLocaleString("en-IN")} row{file.rows === 1 ? "" : "s"}</span></span>
            <button type="button" className={`shrink-0 text-[12.5px] font-medium text-steel-700 underline hover:text-ink ${phoneButton}`} disabled={busy} onClick={() => { setFile(null); setCsv(""); resetPreview(); setFatal(null); }}>Remove</button>
          </div>
        ) : (
          <>
            <label className="sr-only" htmlFor="csv-text">CSV contents</label>
            <textarea id="csv-text" value={csv} onChange={(e) => { setCsv(e.target.value); resetPreview(); }} rows={6} className={`${inputClass} h-auto py-2 font-mono text-[12px]`} placeholder={CSV_EXAMPLE} />
          </>
        )}
        <button type="button" className={btnOutline} disabled={!csv.trim() || busy} onClick={() => preview()}>{busy && !rows && <Spinner />} Preview import</button>
        {fatal && <p role="alert" className="text-[13px] text-sale">{fatal}</p>}
        {rows && !fatal && (
          <>
            <p className="text-[13px]"><strong className="text-emerald-700">{okCount} to import</strong>{unchanged > 0 && <span className="text-steel-500"> · {unchanged} unchanged</span>}{errorCount > 0 && <> · <strong className="text-sale">{errorCount} with errors</strong></>}</p>
            <div className="flex items-center justify-between gap-3">
              <label className="sr-only" htmlFor="import-search">Search the preview</label>
              <input id="import-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by product, SKU or line" className={`${adminInput} w-full max-w-xs`} />
              {edits.size > 0 && <span className="text-[12.5px] text-steel-500">{edits.size} row{edits.size === 1 ? "" : "s"} edited here</span>}
            </div>
            {picked.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 bg-steel-50 border border-line rounded-lg px-3 py-2 text-[13px]">
                <strong>{picked.size} selected</strong>
                <button type="button" className={btnPrimary} disabled={busy} onClick={() => setBulkOpen(true)}><Pencil className="w-4 h-4" aria-hidden /> Edit selected</button>
                <button type="button" className={btnOutline} onClick={() => setPicked(new Set())}>Clear</button>
                {selectable.length > picked.size && <button type="button" className={`ml-auto font-medium underline text-steel-700 hover:text-ink ${phoneButton}`} onClick={() => setPicked(new Set(selectable.map((r) => r.line)))}>Select all {selectable.length.toLocaleString("en-IN")} rows</button>}
              </div>
            )}
            {bulkNote && <p role="status" className="text-[12.5px] text-emerald-800">{bulkNote}</p>}
            {/* The template's columns, in its order. Fixed widths and wrapping keep it from scrolling sideways. */}
            <div className="border border-line rounded-lg max-h-[46vh] overflow-y-auto overflow-x-hidden max-md:overflow-x-auto">
              <table className="w-full max-md:min-w-[880px] table-fixed text-[12px]">
                <colgroup>{IMPORT_COLUMNS.map((c, i) => <col key={i} style={{ width: c.width }} />)}</colgroup>
                <thead className="text-left text-[11px] tracking-wide text-steel-500 border-b border-line sticky top-0 z-10 bg-white">
                  <tr>{IMPORT_COLUMNS.map((c, i) => <th key={i} className={`px-1.5 py-2 font-medium ${c.right ? "text-right" : ""}`}>{i === 0 ? <input type="checkbox" checked={allPicked} disabled={selectable.length === 0} onChange={toggleAll} aria-label="Select all rows" /> : c.name}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line [&_td]:px-1.5 [&_td]:py-2 [&_td]:align-top [&_td]:break-words">
                  {shown.map((r) => (
                    <Fragment key={r.line}>
                      <tr onClick={(e) => onRowClick(e, r)} className={`${r.productName !== null ? "cursor-pointer" : ""} ${r.status === "error" ? "bg-sale/5" : picked.has(r.line) ? "bg-steel-50" : ""}`}>
                        <td>{r.productName !== null && <input type="checkbox" checked={picked.has(r.line)} onChange={() => toggleRow(r.line)} aria-label={`Select line ${r.line}`} />}</td>
                        <td><span className="font-mono">{r.variantId ? `#${r.variantId}` : "—"}</span><div className="text-[10.5px] text-steel-500">line {r.line}</div></td>
                        <td>{r.productName ?? "—"}{(r.edited || edits.has(r.line)) && <span className="ml-1.5 rounded bg-steel-100 px-1.5 py-0.5 text-[10.5px] font-medium text-steel-700">Edited</span>}</td>
                        <td className="font-mono">{r.productSku || r.sku || "—"}</td>
                        <td className="text-right price text-steel-500">{r.publicPricePaise != null ? money(r.publicPricePaise) : "—"}</td>
                        <td className="text-right price">{r.newPricePaise !== null ? money(r.newPricePaise) : "—"}{r.currentPricePaise !== null && r.currentPricePaise !== r.newPricePaise && <div className="text-[10.5px] text-steel-500">was {money(r.currentPricePaise)}</div>}</td>
                        <td>{r.taxBasis === "inclusive" ? "incl. tax" : "excl. tax"}</td>
                        <td>{toSheetDate(r.startsAt) || "—"}</td>
                        <td>{toSheetDate(r.endsAt) || "—"}</td>
                        <td className="text-right">{r.minQty ?? "—"}</td>
                        <td>
                          {r.status === "error" ? <span className="text-sale">{r.errors.join("; ")}</span> : <span className="text-emerald-700"><span className="capitalize">{r.action}</span>{r.changes?.length ? `: ${r.changes.join(", ")}` : ""}{!r.assigned ? " + assign" : ""}</span>}
                          <div className="mt-1 flex flex-wrap items-center gap-x-2">
                            {r.productName !== null && editing !== r.line && (
                              <button type="button" aria-label={`Edit line ${r.line}`} className={`inline-flex items-center gap-1 text-[12px] font-medium text-steel-700 underline hover:text-ink disabled:opacity-50 ${phoneButton}`} disabled={busy} onClick={() => setEditing(r.line)}><Pencil className="h-3 w-3" aria-hidden /> Edit</button>
                            )}
                            {edits.has(r.line) && editing !== r.line && <button type="button" className={`text-[12px] text-steel-500 underline hover:text-ink disabled:opacity-50 ${phoneButton}`} disabled={busy} onClick={() => undoEdit(r.line)}>Undo edit</button>}
                          </div>
                        </td>
                      </tr>
                      {editing === r.line && <ImportRowEditor row={r} columns={IMPORT_COLUMNS.length} onSave={saveEdit} onCancel={() => setEditing(null)} />}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {q && listed.length === 0 && <p className="text-[12.5px] text-steel-500">No rows match "{query.trim()}".</p>}
            {listed.length > shown.length && <p className="text-[12.5px] text-steel-500">Showing {shown.length.toLocaleString("en-IN")} of {listed.length.toLocaleString("en-IN")} rows{errorCount > 0 ? ", errors first" : ""}. Search to find the others; all of them are imported the same way.</p>}
            {busy && <p role="status" className="flex items-center gap-2 text-[13px] text-steel-500"><Spinner /> Saving {okCount.toLocaleString("en-IN")} row{okCount === 1 ? "" : "s"}…</p>}
            {errorCount > 0 && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={skipInvalid} onChange={(e) => setSkipInvalid(e.target.checked)} /> Skip the {errorCount} invalid row{errorCount === 1 ? "" : "s"} and import the rest</label>}
          </>
        )}
        {err && <p role="alert" className="text-[13px] text-sale">{err}</p>}
        <div className="flex justify-end gap-2 pt-2"><button type="button" className={btnOutline} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={!rows || !!fatal || busy || okCount === 0 || (errorCount > 0 && !skipInvalid)} onClick={commit}>{busy && rows && <Spinner />} Import {okCount || ""} row{okCount === 1 ? "" : "s"} as drafts</button></div>
      </div>
    </Modal>
    {bulkOpen && (
      <BulkEditDialog<ImportRow>
        title={`Edit ${picked.size} selected row${picked.size === 1 ? "" : "s"}`}
        rows={pickedRows}
        count={picked.size}
        current={currentBoxes}
        accessWhen="when you import"
        accessNote={<><strong>Applied when you import:</strong> MOQ and Visible take effect for the dealer as soon as the import runs (they have no draft step); prices, tax and dates become drafts until you publish. Nothing changes until then.</>}
        onClose={() => setBulkOpen(false)}
        onApply={applyBulk}
      />
    )}
    </>
  );
}

function CopyModal({ dealerId, onClose, onDone }: { dealerId: string; onClose: () => void; onDone: (text: string) => void }) {
  const { data, error } = useApi(() => adminDealers.list({ pageSize: 100 }), []);
  const [from, setFrom] = useState("");
  const [withPrices, setWithPrices] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const others = useMemo(() => (data?.rows ?? []).filter((d) => d.id !== dealerId && d.assignedCount > 0), [data, dealerId]);
  const chosen = others.find((d) => d.id === from);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDealers.copyFrom(dealerId, from, withPrices);
      onDone(`Copied ${res.assigned} product${res.assigned === 1 ? "" : "s"}${withPrices ? ` and ${res.drafted} draft price${res.drafted === 1 ? "" : "s"}` : ""}. Review, then publish.`);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't copy");
      setBusy(false);
    }
  };
  return (
    <Modal title="Copy terms from another dealer" onClose={onClose}>
      <div className="space-y-3">
        {error && <p role="alert" className="text-sale text-[13px]">{error.message}</p>}
        <div>
          <p className={labelClass}>Copy from</p>
          {!data && !error && <PageLoading />}
          {data && others.length === 0 && <p className="text-[13px] text-steel-500">No other dealer has products to copy yet.</p>}
          {others.length > 0 && <DealerChoiceList dealers={others} value={from} onChange={setFrom} />}
        </div>
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={withPrices} onChange={(e) => setWithPrices(e.target.checked)} /> Also copy their current prices (as drafts)</label>
        <p className="text-[12.5px] text-steel-500">Only products this dealer doesn't already have are added; existing assignments and prices are untouched.</p>
        {err && <p role="alert" className="text-[13px] text-sale">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={btnOutline} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={!from || busy} onClick={go}>{busy && <Spinner />} {chosen ? `Copy ${productCount(chosen.assignedCount)}` : "Choose a dealer"}</button></div>
      </div>
    </Modal>
  );
}

function HistoryModal({ dealerId, row, onClose, onRestored }: { dealerId: string; row: GridRow; onClose: () => void; onRestored: () => void }) {
  const { data, error, loading, reload } = useApi(() => adminDealers.history(dealerId, row.variantId), [dealerId, row.variantId]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const restore = async (ruleId: string) => {
    setBusyId(ruleId);
    setErr(null);
    try {
      await adminDealers.revert(dealerId, ruleId);
      onRestored();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't restore");
      setBusyId(null);
    }
  };
  return (
    <Modal title={`Price history — ${row.name}`} onClose={onClose} wide>
      {loading && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {err && <p role="alert" className="text-[13px] text-sale mb-2">{err}</p>}
      {data && data.rules.length === 0 && <p className="text-[13px] text-steel-500">No prices recorded yet.</p>}
      {data && data.rules.length > 0 && <PriceHistory rules={data.rules} busyId={busyId} onRestore={restore} />}
    </Modal>
  );
}
