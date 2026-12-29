import { useState } from "react";
import { ApiError } from "../../../dealer/lib/transport";
import { btnDanger, btnOutline, inputClass, labelClass, Spinner, useApi } from "../../../dealer/ui";
import { showFieldProblem } from "../../../lib/fieldProblem";
import { Modal } from "./dealerAdminUi";

/**
 * Asks once before a product leaves the website, with a warning for open orders.
 * `reason`: what to do about telling the dealer; "none" for a product that has no dealer.
 */
export function ArchiveProductModal({ name, reason, countOrders, archive, onClose, onDone }: { name: string; reason: "needed" | "optional" | "none"; countOrders: () => Promise<{ count: number | null }>; archive: (note: string | null) => Promise<unknown>; onClose: () => void; onDone: () => void }) {
  const orders = useApi(countOrders, [name]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const count = orders.data?.count;
  const send = async () => {
    if (!note.trim() && reason === "needed") return void showFieldProblem("pz-note", "Tell the dealer why it is being removed.");
    setBusy(true);
    setProblem(null);
    try {
      await archive(note.trim() || null);
      onDone();
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't archive this product");
      setBusy(false);
    }
  };
  return (
    <Modal title="Archive product" onClose={busy ? () => {} : onClose}>
      <div className="space-y-4 text-[13.5px]">
        <p><strong>{name}</strong> will leave the website and be archived in Odoo. Nothing is deleted: old orders and bills keep it, and you can unarchive it later in Products.</p>
        {orders.loading ? <p className="flex items-center gap-2 text-steel-500"><Spinner /> Checking for open orders</p>
          : count ? <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">{count === 1 ? "1 order with this product is" : `${count} orders with this product are`} still open in Odoo. Archiving does not cancel {count === 1 ? "it" : "them"}, but no new orders can come in.</p>
          : count === 0 ? <p className="text-steel-500">No open orders have this product.</p>
          : <p className="text-steel-500">Open orders could not be checked. Look in Odoo first if you are not sure.</p>}
        {reason !== "none" && <div><label htmlFor="pz-note" className={labelClass}>{reason === "optional" ? "Message to the dealer (optional)" : "Reason (the dealer sees this)"}</label><textarea id="pz-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className={`${inputClass} h-auto py-2`} /></div>}
        {problem && <p role="alert" className="text-sale">{problem}</p>}
        <div className="flex gap-2">
          <button type="button" className={btnDanger} disabled={busy || orders.loading} onClick={send}>{busy && <Spinner />} Archive</button>
          <button type="button" className={btnOutline} disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
