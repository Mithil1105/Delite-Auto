import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Check, X } from "lucide-react";
import { dealerApi, type CatalogProduct } from "../lib/dealerApi";
import { ApiError } from "../lib/transport";
import { btnOutline, btnPrimary, inputClass, labelClass } from "../ui";
import { showFieldProblem } from "../../lib/fieldProblem";

type Variant = CatalogProduct["variants"][number];

interface Props {
  product: CatalogProduct;
  /** The chosen option, if any. */
  variant: Variant | undefined;
  /** What the quantity stepper shows; the dealer can change it in the form. */
  quantity: number;
}

const optionLabel = (v: Variant) => (v.attributes.length ? v.attributes.map((a) => `${a.attribute}: ${a.value}`).join(", ") : v.name);

/** An enquiry about one product. No order is placed and the cart is untouched: it reaches Delite as
 * a support request, and the reply shows on the dealer's Support page. */
export function RequestNow(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-pill-gold w-full !py-3.5">Request Now</button>
      {open && <RequestDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function RequestDialog({ product, variant, quantity, onClose }: Props & { onClose: () => void }) {
  const [qty, setQty] = useState(String(quantity));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!(Number(qty) >= 1)) return void showFieldProblem("request-qty", "Enter the quantity you need.");
    setBusy(true);
    setError(null);
    const sku = variant?.sku ?? product.sku;
    const lines = [
      `Product: ${product.name}`,
      sku ? `SKU: ${sku}` : null,
      product.variants.length > 1 ? `Option: ${variant ? optionLabel(variant) : "not chosen"}` : null,
      `Quantity: ${Number(qty)}`,
      note.trim() ? `Note: ${note.trim()}` : null,
    ];
    try {
      const { request } = await dealerApi.createSupportRequest({
        category: "other",
        priority: "normal",
        subject: `Request: ${product.name}`.slice(0, 120),
        description: lines.filter(Boolean).join("\n"),
      });
      setSent(request.number);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send your request. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="request-title">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div className="relative w-full max-w-md min-w-0 max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white rounded-lg shadow-lift p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="request-title" className="text-[17px] font-semibold">{sent ? "Request sent" : "Request this product"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 w-10 h-10 sm:m-0 sm:w-8 sm:h-8 shrink-0 grid place-items-center rounded-md hover:bg-steel-50"><X className="w-4 h-4" /></button>
        </div>
        {sent ? (
          <>
            <p role="status" className="mt-3 text-[13.5px] flex items-start gap-2"><Check className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" aria-hidden />Delite has your request {sent}. Their reply will show on your Support page.</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Link to="/support" className={btnOutline}>View my requests</Link>
              <button type="button" onClick={onClose} className={btnPrimary} autoFocus>Done</button>
            </div>
          </>
        ) : (
          <form onSubmit={send} className="mt-1">
            <p className="break-words text-[13px] text-steel-500">{product.name}{variant && product.variants.length > 1 ? ` — ${optionLabel(variant)}` : ""}</p>
            <div className="mt-4">
              <label htmlFor="request-qty" className={labelClass}>Quantity needed</label>
              <input id="request-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="e.g. 25" className={`${inputClass} !w-32`} autoFocus />
            </div>
            <div className="mt-4">
              <label htmlFor="request-note" className={labelClass}>Message (optional)</label>
              <textarea id="request-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} placeholder="e.g. Need these before Friday. Can you do a better rate?" className={`${inputClass} h-auto py-2 leading-relaxed`} />
            </div>
            <p className="mt-3 text-[12px] text-steel-500">This is an enquiry only. No order is placed.</p>
            {error && <p role="alert" className="mt-2 text-[12.5px] text-sale">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={onClose} className={btnOutline}>Cancel</button>
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Sending…" : "Send request"}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
