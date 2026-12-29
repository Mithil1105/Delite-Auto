// "Edit selected": the same price / tax / dates / MOQ / visibility for every ticked product.
// Price, tax and dates become unsaved edits in the grid (reviewed, then Save draft and Publish).
// MOQ and visibility are live at once, as they are on a single row, and the window says so.
import { useMemo, useState, type ReactNode } from "react";
import { ApiError } from "../../../dealer/lib/transport";
import { btnOutline, btnPrimary, ErrorState, labelClass, Spinner, useApi } from "../../../dealer/ui";
import { Loader } from "../../../components/ui/Loader";
import { adminDealers, type GridRow, type TaxBasis } from "./adminDealerApi";
import type { BulkMode } from "./BulkPricing";
import { allAssigned } from "./masterCatalogue";
import { planBulkEdit, nothingToChange, type BulkFields, type BulkPlan, type DateChange, type GridEdit, type PriceChange } from "./bulkEdit";
import { adminInput, Modal } from "./dealerAdminUi";
import { moqProblem } from "./MoqField";
import { PriceInput } from "./PriceInput";

type PriceMode = "leave" | "set" | BulkMode;
type DateMode = "leave" | "set" | "clear";

const PRICE_MODES: { id: PriceMode; label: string }[] = [
  { id: "leave", label: "Leave as is" },
  { id: "set", label: "Set to ₹" },
  { id: "percentUp", label: "Increase by %" },
  { id: "percentDown", label: "Decrease by %" },
  { id: "amountUp", label: "Increase by ₹" },
  { id: "amountDown", label: "Decrease by ₹" },
];

export interface BulkEditResult {
  edits: BulkPlan["edits"];
  skipped: BulkPlan["skipped"];
  unchanged: number;
  /** Set when MOQ or visibility were applied (they are live already). */
  access: { updated: number; unchanged: number; notAssigned: number } | null;
}

/** MOQ and visibility to set on every ticked row (null = leave as is). */
export interface BulkValues {
  moq: number | null;
  visible: boolean | null;
}

/**
 * The window itself, the same for the catalogue grid and the import preview. The caller supplies the ticked
 * rows, what their boxes hold now, and what Apply does with the plan.
 */
export function BulkEditDialog<R>({ title, rows, count, error, onRetry, current, accessNote, accessWhen, onClose, onApply }: {
  title: string;
  /** The ticked rows; undefined while they load. */
  rows: R[] | undefined;
  /** Shown on the button until `rows` has loaded. */
  count: number;
  error?: ApiError | null;
  onRetry?: () => void;
  /** What a row's boxes hold now. */
  current: (row: R) => GridEdit;
  /** The yellow note about MOQ and Visible. */
  accessNote: ReactNode;
  /** When MOQ / Visible take effect, for the summary line ("now", "when you import"). */
  accessWhen: string;
  onClose: () => void;
  onApply: (plan: BulkPlan<R>, values: BulkValues) => Promise<void> | void;
}) {
  const [priceMode, setPriceMode] = useState<PriceMode>("leave");
  const [priceValue, setPriceValue] = useState("");
  const [basis, setBasis] = useState<TaxBasis | "leave">("leave");
  const [fromMode, setFromMode] = useState<DateMode>("leave");
  const [fromDay, setFromDay] = useState("");
  const [toMode, setToMode] = useState<DateMode>("leave");
  const [toDay, setToDay] = useState("");
  const [moq, setMoq] = useState("");
  const [visible, setVisible] = useState<"leave" | "yes" | "no">("leave");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const list = rows ?? [];

  // What is wrong with what was typed (null = fine or untouched).
  const amount = Number(priceValue);
  const priceProblem =
    priceMode === "leave" ? null
    : priceValue.trim() === "" ? "Enter a number."
    : !Number.isFinite(amount) || amount <= 0 ? "Enter a number above zero."
    : priceMode === "percentDown" && amount >= 100 ? "A decrease must be below 100%."
    : priceMode.startsWith("percent") && amount > 1000 ? "A percentage can be at most 1000."
    : priceMode === "set" && !/^\d+(\.\d{1,2})?$/.test(priceValue.trim()) ? "Up to 2 decimals."
    : null;
  const fromProblem = fromMode === "set" && !fromDay ? "Pick a date." : null;
  const toProblem = toMode === "set" && !toDay ? "Pick a date." : null;
  const moqChange = moq.trim() !== "";
  const moqIssue = moqChange ? moqProblem(moq) : null;
  const problem = priceProblem || fromProblem || toProblem || moqIssue;

  const fields: BulkFields = {
    price: (priceMode === "leave" || priceProblem ? { mode: "leave" } : priceMode === "set" ? { mode: "set", rupees: Number(priceValue) } : { mode: priceMode, value: amount }) as PriceChange,
    basis,
    from: (fromMode === "set" ? (fromProblem ? { mode: "leave" } : { mode: "set", day: fromDay }) : { mode: fromMode }) as DateChange,
    to: (toMode === "set" ? (toProblem ? { mode: "leave" } : { mode: "set", day: toDay }) : { mode: toMode }) as DateChange,
  };
  const plan = useMemo(() => planBulkEdit(list, current, fields), [rows, current, priceMode, priceValue, basis, fromMode, fromDay, toMode, toDay]); // eslint-disable-line react-hooks/exhaustive-deps
  const gridChange = !nothingToChange(fields);
  const accessChange = (moqChange && !moqIssue) || visible !== "leave";
  const skippedCount = plan.skipped.noPrice + plan.skipped.zeroPrice + plan.skipped.badDates;
  const ready = !problem && (gridChange || accessChange) && list.length > 0;

  const apply = async () => {
    setBusy(true);
    setErr(null);
    try {
      await onApply(plan, { moq: moqChange && !moqIssue ? Number(moq) : null, visible: visible === "leave" ? null : visible === "yes" });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't apply the change");
      setBusy(false);
    }
  };

  const row = "grid grid-cols-[7.5rem_1fr] items-start gap-3";
  const note = (text: string | null) => (text ? <p role="alert" className="mt-1 text-[12px] text-sale">{text}</p> : null);
  const dateField = (id: string, label: string, mode: DateMode, setMode: (m: DateMode) => void, day: string, setDay: (d: string) => void, problemText: string | null) => (
    <div className={row}>
      <label className={`${labelClass} pt-2`} htmlFor={`${id}-mode`}>{label}</label>
      <div>
        <div className="flex flex-wrap gap-2">
          <select id={`${id}-mode`} className={`${adminInput} w-36`} value={mode} onChange={(e) => setMode(e.target.value as DateMode)}>
            <option value="leave">Leave as is</option>
            <option value="set">Set date</option>
            <option value="clear">Clear (no date)</option>
          </select>
          {mode === "set" && <input id={`${id}-day`} type="date" aria-label={`${label} date`} className={`${adminInput} w-40`} value={day} onChange={(e) => setDay(e.target.value)} />}
        </div>
        {note(problemText)}
      </div>
    </div>
  );

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-[12.5px] text-steel-500">Only the fields you change are applied. Price, tax and dates go into the grid as <strong>unsaved changes</strong> for you to check, then Save draft and Publish.</p>

        <div className={row}>
          <label className={`${labelClass} pt-2`} htmlFor="be-price-mode">Dealer price</label>
          <div>
            <div className="flex flex-wrap gap-2">
              <select id="be-price-mode" className={`${adminInput} w-40`} value={priceMode} onChange={(e) => setPriceMode(e.target.value as PriceMode)}>
                {PRICE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              {priceMode !== "leave" && <PriceInput id="be-price-value" aria-label="Price or amount" className={`${adminInput} w-32 text-right`} value={priceValue} onChange={setPriceValue} placeholder={priceMode.startsWith("percent") ? "e.g. 5" : "e.g. 100"} />}
            </div>
            {note(priceProblem && priceValue.trim() !== "" ? priceProblem : null)}
          </div>
        </div>

        <div className={row}>
          <label className={`${labelClass} pt-2`} htmlFor="be-tax">Tax</label>
          <select id="be-tax" className={`${adminInput} w-40`} value={basis} onChange={(e) => setBasis(e.target.value as TaxBasis | "leave")}>
            <option value="leave">Leave as is</option>
            <option value="exclusive">excl. tax</option>
            <option value="inclusive">incl. tax</option>
          </select>
        </div>

        {dateField("be-from", "From", fromMode, setFromMode, fromDay, setFromDay, fromProblem)}
        {dateField("be-until", "Until", toMode, setToMode, toDay, setToDay, toProblem)}

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-3">
          <p className="text-[12.5px] text-amber-900">{accessNote}</p>
          <div className={row}>
            <label className={`${labelClass} pt-2`} htmlFor="be-moq">MOQ</label>
            <div>
              <input id="be-moq" inputMode="numeric" className={`${adminInput} w-28 text-right`} value={moq} onChange={(e) => setMoq(e.target.value.replace(/[^\d]/g, ""))} placeholder="Leave as is" />
              {note(moqIssue)}
            </div>
          </div>
          <div className={row}>
            <label className={`${labelClass} pt-2`} htmlFor="be-visible">Visible</label>
            <select id="be-visible" className={`${adminInput} w-40`} value={visible} onChange={(e) => setVisible(e.target.value as "leave" | "yes" | "no")}>
              <option value="leave">Leave as is</option>
              <option value="yes">Visible</option>
              <option value="no">Hidden</option>
            </select>
          </div>
        </div>

        {error && <ErrorState error={error} onRetry={onRetry} />}
        {!rows && !error && <Loader label="Loading the selected products…" />}
        {rows && (
          <div role="status" className="rounded-lg bg-steel-50 px-3 py-2 text-[13px] space-y-0.5">
            {!(gridChange || accessChange) && <p className="text-steel-500">Choose what to change above.</p>}
            {gridChange && <p><strong>{plan.edits.length}</strong> of {rows.length} product{rows.length === 1 ? "" : "s"} will get unsaved price, tax or date changes{plan.unchanged > 0 ? ` (${plan.unchanged} already match)` : ""}.</p>}
            {gridChange && skippedCount > 0 && (
              <p className="text-amber-800">
                {skippedCount} skipped:{plan.skipped.noPrice > 0 ? ` ${plan.skipped.noPrice} with no price yet;` : ""}{plan.skipped.zeroPrice > 0 ? ` ${plan.skipped.zeroPrice} where the price would drop to zero;` : ""}{plan.skipped.badDates > 0 ? ` ${plan.skipped.badDates} where Until is not after From;` : ""}
              </p>
            )}
            {accessChange && <p>MOQ / Visible will be applied to <strong>{rows.length}</strong> product{rows.length === 1 ? "" : "s"} {accessWhen}.</p>}
          </div>
        )}
        {err && <p role="alert" className="text-[13px] text-sale">{err}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={!ready || busy} onClick={apply}>{busy && <Spinner />} Apply to {list.length || count} product{(list.length || count) === 1 ? "" : "s"}</button>
        </div>
      </div>
    </Modal>
  );
}

/** The catalogue grid's version: loads the ticked products, and applies MOQ / Visible to the dealer at once. */
export function BulkEditModal({ dealerId, selected, current, onClose, onApply }: {
  dealerId: string;
  /** The ticked products. */
  selected: number[];
  /** What a row's boxes hold now (unsaved edit, else draft, else live). */
  current: (row: GridRow) => GridEdit;
  onClose: () => void;
  onApply: (result: BulkEditResult) => void;
}) {
  const { data, error, reload } = useApi(() => allAssigned(dealerId), [dealerId]);
  const picked = useMemo(() => new Set(selected), [selected]);
  const rows = useMemo(() => data?.filter((r) => picked.has(r.variantId)), [data, picked]);
  return (
    <BulkEditDialog<GridRow>
      title={`Edit ${selected.length} selected product${selected.length === 1 ? "" : "s"}`}
      rows={rows}
      count={selected.length}
      error={error}
      onRetry={reload}
      current={current}
      accessWhen="now"
      accessNote={<><strong>Live straight away:</strong> MOQ and Visible are applied to the dealer as soon as you click Apply (they have no draft step). Hiding a product also removes it from open carts.</>}
      onClose={onClose}
      onApply={async (plan, values) => {
        const access = values.moq !== null || values.visible !== null
          ? await adminDealers.updateAccessMany(dealerId, (rows ?? []).map((r) => r.variantId), { ...(values.moq !== null ? { minQty: values.moq } : {}), ...(values.visible !== null ? { isVisible: values.visible } : {}) })
          : null;
        onApply({ edits: plan.edits, skipped: plan.skipped, unchanged: plan.unchanged, access });
      }}
    />
  );
}
