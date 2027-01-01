import { useEffect, useState, type FormEvent } from "react";
import { MessageCircle } from "lucide-react";
import { formatWhatsApp } from "../../../components/service/whatsapp";
import { cleanMobileInput, mobileProblem } from "../../../dealer/lib/loginInput";
import { btnOutline, inputClass } from "../../../dealer/ui";
import { showFieldProblem } from "../../../lib/fieldProblem";
import { getServiceWhatsApp, saveServiceWhatsApp } from "../../../services/services/serviceService";
import { normalizeMobile } from "../../../../supabase/functions/_shared/dealer/mobile";
import { useActivityLog } from "../../hooks/useActivityLog";
import { Modal } from "../dealers/dealerAdminUi";

/** The number that "Enquire on WhatsApp" opens a chat with: the button shows it, a click changes it. */
export function WhatsAppNumber({ onDone }: { onDone: (text: string) => void }) {
  const { logActivity } = useActivityLog();
  const [number, setNumber] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    getServiceWhatsApp().then((n) => !cancelled && setNumber(n)).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [again]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next = normalizeMobile(value);
    if (!next) return void showFieldProblem("service-whatsapp", mobileProblem(value) ?? "Enter a valid mobile number");
    setBusy(true);
    setError(null);
    try {
      await saveServiceWhatsApp(next);
      setNumber(next);
      setOpen(false);
      onDone(`WhatsApp enquiries now go to ${formatWhatsApp(next)}`);
      void logActivity("service.whatsapp_changed", "service_settings", undefined, { number: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the number. Please try again");
    } finally {
      setBusy(false);
    }
  };

  if (failed) return <button type="button" className={btnOutline} onClick={() => setAgain((n) => n + 1)}>Couldn't load the WhatsApp number. Try again</button>;
  return (
    <>
      <button
        type="button"
        className={btnOutline}
        disabled={!number}
        onClick={() => {
          setValue(formatWhatsApp(number!));
          setError(null);
          setOpen(true);
        }}
      >
        <MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden /> WhatsApp number{number ? `: ${formatWhatsApp(number)}` : ""}
      </button>
      {open && (
        <Modal title="WhatsApp number for services" onClose={() => setOpen(false)}>
          <form noValidate onSubmit={save}>
            <label htmlFor="service-whatsapp" className="mb-1.5 block text-[13px] font-semibold">Mobile number</label>
            <input id="service-whatsapp" type="tel" inputMode="tel" maxLength={20} className={inputClass} value={value} onChange={(e) => setValue(cleanMobileInput(e.target.value))} />
            <p className="mt-1.5 text-[12.5px] text-steel-500">“Enquire on WhatsApp” on every service opens a chat with this number</p>
            {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-sale">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={btnOutline} onClick={() => setOpen(false)}>Cancel</button>
              <button type="submit" className="btn-dark text-sm" disabled={busy || normalizeMobile(value) === number}>{busy ? "Saving" : "Save number"}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
