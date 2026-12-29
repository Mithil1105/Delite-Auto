// Raise or lower many dealer prices at once. Nothing is saved here: the new figures go into the
// grid's "Dealer price" boxes, and the admin reviews them before Save draft and Publish.
import { useState } from "react";
import { Search, X } from "lucide-react";
import { rupeesToPaise } from "../../../../supabase/functions/_shared/dealer/pricing";
import { btnOutline, btnPrimary, ErrorState, inputClass, labelClass, money, useApi } from "../../../dealer/ui";
import { useDebounced } from "../../../hooks/useDebounced";
import { Loader } from "../../../components/ui/Loader";
import type { GridRow } from "./adminDealerApi";
import { Modal } from "./dealerAdminUi";
import { useProductImages } from "./GridProduct";
import { allAssigned, matchesText } from "./masterCatalogue";
import { Picture } from "./ProductGallery";
import { PriceInput } from "./PriceInput";

/** Drawing thousands of rows makes typing slow; the search finds the rest. */
const DRAWN_ROWS = 200;

export type BulkMode = "percentUp" | "percentDown" | "amountUp" | "amountDown";

const MODES: { id: BulkMode; label: string }[] = [
  { id: "percentUp", label: "Increase by %" },
  { id: "percentDown", label: "Decrease by %" },
  { id: "amountUp", label: "Increase by ₹" },
  { id: "amountDown", label: "Decrease by ₹" },
];

/** The new price in paise, or null if it would be zero or less. */
export function bulkPrice(paise: number, mode: BulkMode, value: number): number | null {
  const change = mode.startsWith("percent") ? Math.round((paise * value) / 100) : rupeesToPaise(value);
  const next = mode.endsWith("Up") ? paise + change : paise - change;
  return next > 0 ? next : null;
}

export function BulkPricingModal({ dealerId, initial, priceOf, onClose, onApply }: {
  dealerId: string;
  /** Rows already ticked in the grid. */
  initial: number[];
  /** What the row's price box shows now, in paise; null if it has no price. */
  priceOf: (row: GridRow) => number | null;
  onClose: () => void;
  onApply: (changes: { row: GridRow; pricePaise: number }[]) => void;
}) {
  const { data, error, reload } = useApi(() => allAssigned(dealerId), [dealerId]);
  const [mode, setMode] = useState<BulkMode>("percentUp");
  const [value, setValue] = useState("");
  const [q, setQ] = useState("");
  const settledQ = useDebounced(q);
  const [picked, setPicked] = useState<Set<number>>(new Set(initial));

  const rows = data ?? [];
  const shown = rows.filter((r) => matchesText([r.name], [r.sku], q));
  const images = useProductImages(rows.filter((r) => matchesText([r.name], [r.sku], settledQ)).slice(0, 60).map((r) => r.templateId));

  const amount = Number(value);
  const percent = mode.startsWith("percent");
  const problem =
    value.trim() === "" ? null
    : !Number.isFinite(amount) || amount <= 0 ? "Enter a number above zero."
    : percent && mode === "percentDown" && amount >= 100 ? "A decrease must be below 100%."
    : percent && amount > 1000 ? "A percentage can be at most 1000."
    : null;
  const ready = value.trim() !== "" && !problem;

  const next = (row: GridRow) => {
    const now = priceOf(row);
    return now === null || !ready ? null : bulkPrice(now, mode, amount);
  };
  const changes = rows.flatMap((row) => {
    const pricePaise = picked.has(row.variantId) ? next(row) : null;
    return pricePaise === null ? [] : [{ row, pricePaise }];
  });
  const skipped = ready ? picked.size - changes.length : 0;

  const selectable = shown.filter((r) => priceOf(r) !== null);
  const allPicked = selectable.length > 0 && selectable.every((r) => picked.has(r.variantId));
  const toggleAll = () =>
    setPicked((s) => {
      const copy = new Set(s);
      for (const r of selectable) {
        if (allPicked) copy.delete(r.variantId);
        else copy.add(r.variantId);
      }
      return copy;
    });
  const toggle = (id: number) =>
    setPicked((s) => {
      const copy = new Set(s);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });

  return (
    <Modal title="Bulk pricing" onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_12rem] gap-3 items-end">
          <fieldset>
            <legend className={labelClass}>Change</legend>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {MODES.map((m) => (
                <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className={`h-10 px-2 rounded-md border text-[13px] font-medium ${mode === m.id ? "bg-ink text-white border-ink" : "bg-white border-line hover:bg-steel-50"}`}>{m.label}</button>
              ))}
            </div>
          </fieldset>
          <div>
            <label className={labelClass} htmlFor="bulk-value">{percent ? "Percentage" : "Amount (₹)"}</label>
            <PriceInput id="bulk-value" className={inputClass} value={value} onChange={setValue} placeholder={percent ? "e.g. 5" : "e.g. 100"} />
          </div>
        </div>
        {problem && <p role="alert" className="text-[13px] text-sale">{problem}</p>}

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-3 text-steel-500" aria-hidden />
          <label htmlFor="bulk-q" className="sr-only">Search products</label>
          <input id="bulk-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products or SKU" className={`${inputClass} pl-9 pr-9`} />
          {q && <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute right-2 top-2 p-1 text-steel-500 hover:text-ink"><X className="w-4 h-4" /></button>}
        </div>

        {error && <ErrorState error={error} onRetry={reload} />}
        {!data && !error && <Loader label="Loading products…" />}
        {data && (
          <>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={allPicked} disabled={selectable.length === 0} onChange={toggleAll} />
                Select all {selectable.length} product{selectable.length === 1 ? "" : "s"}
              </label>
              <span className="text-steel-500">{picked.size} selected</span>
            </div>
            <ul className="border border-line rounded-lg divide-y divide-line max-h-[38vh] overflow-y-auto">
              {shown.length === 0 && <li className="p-4 text-[13px] text-steel-500">No product matches “{q}”.</li>}
              {shown.slice(0, DRAWN_ROWS).map((row) => {
                const now = priceOf(row);
                const after = picked.has(row.variantId) ? next(row) : null;
                return (
                  <li key={row.variantId}>
                    <label className={`flex items-center gap-3 p-2.5 text-[13px] ${now === null ? "opacity-60" : "cursor-pointer hover:bg-steel-50"}`}>
                      <input type="checkbox" checked={picked.has(row.variantId)} disabled={now === null} onChange={() => toggle(row.variantId)} />
                      <Picture key={images.get(row.templateId)} src={images.get(row.templateId) ?? null} className="w-10 h-10 shrink-0 rounded border border-line" />
                      <span className="flex-1 min-w-0">
                        <span className="block font-medium leading-snug">{row.name}</span>
                        <span className="block text-[11px] text-steel-500">{row.sku ? `SKU ${row.sku}` : `#${row.variantId}`}</span>
                      </span>
                      <span className="text-right whitespace-nowrap">
                        {now === null ? <span className="text-steel-500">No price yet</span> : <span className={`price ${after !== null ? "text-steel-500 line-through" : ""}`}>{money(now)}</span>}
                        {after !== null && <span className="block price font-semibold">{money(after)}</span>}
                        {ready && picked.has(row.variantId) && now !== null && after === null && <span className="block text-[11px] text-sale">Would be ₹0 or less</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {shown.length > DRAWN_ROWS && <p className="text-[12px] text-steel-500">Showing the first {DRAWN_ROWS} of {shown.length}. Search to see others.</p>}
          </>
        )}

        <p className="text-[12.5px] text-steel-500">
          The new prices are filled into the Dealer price boxes. Check them, then Save draft and Publish.
          {skipped > 0 && ` ${skipped} selected product${skipped === 1 ? " has" : "s have"} no usable price and will be left as is.`}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={changes.length === 0} onClick={() => onApply(changes)}>
            {changes.length > 0 ? `Set ${changes.length} new price${changes.length === 1 ? "" : "s"}` : "Set new prices"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
