// The editor under a row of the import preview. Changes are sent to the server with the file; the server
// checks them with the same rules as file cells, so this only catches the obvious mistakes early.
import { useState } from "react";
import { formChanged } from "../../../lib/formChanged";
import { btnOutline, btnPrimary } from "../../../dealer/ui";
import type { ImportEdit, ImportRow, TaxBasis } from "./adminDealerApi";
import { adminInput, toDateInput } from "./dealerAdminUi";
import { moqProblem } from "./MoqField";
import { PriceInput } from "./PriceInput";

export interface EditDraft {
  price: string;
  tax: TaxBasis;
  from: string;
  until: string;
  moq: string;
}

/** What is wrong with each box (none when it is fine). A blank price, MOQ or date means "leave it". */
export function importEditProblems(d: EditDraft): Partial<Record<"price" | "moq" | "until", string>> {
  const out: Partial<Record<"price" | "moq" | "until", string>> = {};
  const price = d.price.replace(/[₹,\s]/g, "");
  if (price && (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0)) out.price = "A positive amount, up to 2 decimals";
  if (d.moq.trim() && moqProblem(d.moq)) out.moq = "A whole number, 1 or more";
  if (d.from && d.until && d.until <= d.from) out.until = "Must be after From";
  return out;
}

export function draftOf(row: ImportRow): EditDraft {
  return {
    price: row.newPricePaise !== null ? (row.newPricePaise / 100).toFixed(2) : "",
    tax: row.taxBasis ?? "exclusive",
    from: toDateInput(row.startsAt ?? null),
    until: toDateInput(row.endsAt ?? null),
    moq: row.minQty != null ? String(row.minQty) : "",
  };
}

export function ImportRowEditor({ row, columns = 10, onSave, onCancel }: { row: ImportRow; columns?: number; onSave: (edit: ImportEdit) => void; onCancel: () => void }) {
  const [d, setD] = useState<EditDraft>(() => draftOf(row));
  const problems = importEditProblems(d);
  const bad = Object.keys(problems).length > 0;
  const id = `ie-${row.line}`;
  const field = "flex flex-col gap-1 text-[11.5px] font-medium text-steel-600";
  const note = (text?: string) => (text ? <span role="alert" className="text-[11px] font-normal text-sale">{text}</span> : null);
  return (
    <tr className="bg-steel-50">
      <td colSpan={columns} className="p-3">
        <form
          className="flex flex-wrap items-start gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!bad) onSave({ line: row.line, price: d.price.replace(/[₹,\s]/g, ""), tax: d.tax, from: d.from, until: d.until, moq: d.moq.trim() });
          }}
        >
          <div className={field}>
            <label htmlFor={`${id}-price`}>Dealer price (₹)</label>
            <PriceInput id={`${id}-price`} value={d.price} onChange={(price) => setD({ ...d, price })} className={`${adminInput} w-32 text-right`} placeholder="0.00" />
            {note(problems.price)}
          </div>
          <div className={field}>
            <label htmlFor={`${id}-tax`}>Tax</label>
            <select id={`${id}-tax`} value={d.tax} onChange={(e) => setD({ ...d, tax: e.target.value as TaxBasis })} className={`${adminInput} w-28`}>
              <option value="exclusive">excl. tax</option>
              <option value="inclusive">incl. tax</option>
            </select>
          </div>
          <div className={field}>
            <label htmlFor={`${id}-from`}>From</label>
            <input id={`${id}-from`} type="date" value={d.from} onChange={(e) => setD({ ...d, from: e.target.value })} className={`${adminInput} w-36`} />
          </div>
          <div className={field}>
            <label htmlFor={`${id}-until`}>Until</label>
            <input id={`${id}-until`} type="date" value={d.until} onChange={(e) => setD({ ...d, until: e.target.value })} className={`${adminInput} w-36`} />
            {note(problems.until)}
          </div>
          <div className={field}>
            <label htmlFor={`${id}-moq`}>MOQ</label>
            <input id={`${id}-moq`} inputMode="numeric" value={d.moq} onChange={(e) => setD({ ...d, moq: e.target.value.replace(/[^\d]/g, "") })} className={`${adminInput} w-20 text-right`} placeholder="—" />
            {note(problems.moq)}
          </div>
          <div className="flex items-center gap-2 self-end pb-0.5">
            <button type="submit" className={btnPrimary} disabled={bad || !formChanged(d, draftOf(row))}>Save row</button>
            <button type="button" className={btnOutline} onClick={onCancel}>Cancel</button>
          </div>
        </form>
      </td>
    </tr>
  );
}
