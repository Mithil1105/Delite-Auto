import { useState } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { showFieldProblem } from "../../lib/fieldProblem";
import { dealerApi } from "../lib/dealerApi";
import type { ProductRequest } from "../lib/productRequests";
import { ApiError } from "../lib/transport";
import { btnDanger, btnOutline, inputClass, labelClass, Spinner } from "../ui";

/** Before approval a product is simply deleted. Once it is in Odoo, the dealer asks and Delite decides. */
export function RemoveProduct({ request: r, onClose, onDone }: { request: ProductRequest; onClose: () => void; onDone: (text: string) => void }) {
  const ask = r.status === "approved";
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async () => {
    if (ask && !reason.trim()) return void showFieldProblem("rp-reason", "Tell Delite why.");
    setBusy(true);
    setProblem(null);
    try {
      await (ask ? dealerApi.askProductRemoval(r.id, reason.trim()) : dealerApi.deleteProductRequest(r.id));
      onDone(ask ? `Delite was asked to remove ${r.name}. Nothing changes until they answer.` : `${r.name} was deleted.`);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "That didn't work. Please try again");
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={ask ? "Ask Delite to remove this product" : "Delete this product?"} size="md">
      <div className="space-y-4 text-[14px]">
        <p className="font-semibold break-words">{r.name}</p>
        {ask ? (
          <>
            <p className="text-steel-500">Delite will check it first. Orders already placed are not cancelled.</p>
            <div>
              <label htmlFor="rp-reason" className={labelClass}>Reason</label>
              <textarea id="rp-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} placeholder="e.g. No more stock" className={`${inputClass} h-auto py-2`} />
            </div>
          </>
        ) : <p className="text-steel-500">It will be removed from your list for good, with its photos. Delite will not review it.</p>}
        {problem && <p role="alert" className="text-sale">{problem}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnDanger} disabled={busy} onClick={send}>{busy && <Spinner />} {ask ? "Send request" : "Delete"}</button>
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Dialog>
  );
}
