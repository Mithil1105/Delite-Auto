import { useEffect, useState } from "react";
import { adminInput } from "./dealerAdminUi";

const MAX_QTY = 100_000;

/** What is wrong with a minimum order quantity, or null when it can be saved. */
export function moqProblem(value: string): string | null {
  if (/^\d+$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= MAX_QTY) return null;
  return `MOQ must be a whole number from 1 to ${MAX_QTY.toLocaleString("en-IN")}.`;
}

/** Minimum order quantity for one product. Problems show while typing; saved on leaving the box or Enter. */
export function MoqField({ name, minQty, onSave }: { name: string; minQty: number; onSave: (patch: { minQty: number }) => void }) {
  const [moq, setMoq] = useState(String(minQty));
  useEffect(() => setMoq(String(minQty)), [minQty]);
  const problem = moqProblem(moq);
  const save = () => {
    if (!problem && Number(moq) !== minQty) onSave({ minQty: Number(moq) });
  };

  return (
    <div className="space-y-1">
      <label className="flex items-center gap-1.5" title="Minimum order quantity">
        <span className="w-8 shrink-0 text-[11px] text-steel-500 min-[1480px]:sr-only">MOQ</span>
        <input aria-label={`Minimum quantity, ${name}`} aria-invalid={!!problem} value={moq} inputMode="numeric" onChange={(e) => setMoq(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} className={`${adminInput} !w-16 text-right ${problem ? "!border-sale" : ""}`} />
      </label>
      {problem && <p role="alert" className="w-24 text-[11px] leading-snug text-sale">{problem} Not saved.</p>}
    </div>
  );
}
