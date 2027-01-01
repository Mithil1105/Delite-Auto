import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, X } from "lucide-react";
import { useLang } from "../../i18n/LanguageContext";
import { clearFieldProblem, showFieldProblem } from "../../lib/fieldProblem";
import { cleanMobileInput, mobileProblem } from "../../dealer/lib/loginInput";
import { sendEnquiry, type Service } from "../../services/services/serviceService";

const input = "w-full h-11 px-3.5 rounded-lg border border-line bg-white text-[14px] focus:outline-none focus:border-ink transition-colors";

/** The form a customer fills in to ask about a service. */
export function EnquiryDialog({ service, option, onClose }: { service: Service; option?: string; onClose: () => void }) {
  const { t } = useLang();
  const [form, setForm] = useState({ name: "", phone: "", email: "", vehicle: "", message: "", website: "" });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Keyboard users stay inside the window, Escape closes it, and the page behind keeps still.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current?.querySelector<HTMLElement>("#enquiry-name")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab") return;
      const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not([tabindex='-1']), textarea") ?? [])];
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (all.length && (document.activeElement === edge || !box.current?.contains(document.activeElement))) {
        e.preventDefault();
        (e.shiftKey ? all[all.length - 1] : all[0]).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      clearFieldProblem();
      before?.focus?.();
    };
  }, []);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);
    if (!form.name.trim()) return void showFieldProblem("enquiry-name", t("services.nameNeeded"));
    if (mobileProblem(form.phone)) return void showFieldProblem("enquiry-phone", t("services.mobileNeeded"));
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) return void showFieldProblem("enquiry-email", t("services.emailWrong"));
    setSending(true);
    const problem = await sendEnquiry({ serviceId: service.id, option, ...form });
    setSending(false);
    if (problem) setError(problem);
    else setSent(true);
  };

  const label = "block text-[13px] font-semibold mb-1.5";
  const optional = <span className="font-normal text-steel-500"> ({t("services.optional")})</span>;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="enquiry-title" className="flex max-h-[calc(100dvh-24px)] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-lift sm:rounded-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line py-3 pl-5 pr-3">
          <div className="min-w-0 py-1">
            <h2 id="enquiry-title" className="text-[17px] font-semibold leading-tight">{t("services.enquiryTitle")}</h2>
            <p className="mt-1 break-words text-[13px] text-steel-500">{service.name}{option ? ` · ${option}` : ""}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("services.close")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-steel-100"><X className="h-4 w-4" aria-hidden /></button>
        </div>
        {sent ? (
          <div role="status" className="flex flex-col items-center px-6 py-10 text-center">
            <CheckCircle2 className="mb-3 h-12 w-12 text-emerald-600" aria-hidden />
            <h3 className="mb-1 text-[18px] font-semibold">{t("services.sentTitle")}</h3>
            <p className="mb-6 max-w-[40ch] text-[14px] text-steel-500">{t("services.sentText")}</p>
            <button type="button" onClick={onClose} className="btn-pill-dark justify-center">{t("services.close")}</button>
          </div>
        ) : (
          <form noValidate onSubmit={submit} className="flex min-h-0 flex-col">
            <div className="grid min-h-0 gap-4 overflow-y-auto px-5 py-4 sm:grid-cols-2">
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <input tabIndex={-1} autoComplete="off" name="website" value={form.website} onChange={set("website")} />
              </div>
              <div>
                <label htmlFor="enquiry-name" className={label}>{t("services.name")}</label>
                <input id="enquiry-name" autoComplete="name" maxLength={100} className={input} value={form.name} onChange={set("name")} />
              </div>
              <div>
                <label htmlFor="enquiry-phone" className={label}>{t("services.mobile")}</label>
                <input id="enquiry-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="98765 43210" className={input} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: cleanMobileInput(e.target.value) }))} />
              </div>
              <div>
                <label htmlFor="enquiry-vehicle" className={label}>{t("services.vehicle")}{optional}</label>
                <input id="enquiry-vehicle" maxLength={100} placeholder={t("contactForm.vehiclePlaceholder")} className={input} value={form.vehicle} onChange={set("vehicle")} />
              </div>
              <div>
                <label htmlFor="enquiry-email" className={label}>{t("services.email")}{optional}</label>
                <input id="enquiry-email" type="email" autoComplete="email" maxLength={200} className={input} value={form.email} onChange={set("email")} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="enquiry-message" className={label}>{t("services.message")}{optional}</label>
                <textarea id="enquiry-message" rows={3} maxLength={2000} className={`${input} !h-auto py-2.5`} value={form.message} onChange={set("message")} />
              </div>
            </div>
            <div className="shrink-0 border-t border-line px-5 py-3">
              {error && <p role="alert" className="mb-2 text-[13px] font-semibold text-sale">{error}</p>}
              <button type="submit" disabled={sending} className="btn-pill-dark w-full justify-center !py-3.5 disabled:opacity-50">{sending ? t("services.sending") : t("services.send")}</button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
