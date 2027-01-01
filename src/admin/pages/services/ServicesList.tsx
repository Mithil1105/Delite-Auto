import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { btnDanger, btnOutline } from "../../../dealer/ui";
import { ProductMedia } from "../../../components/product/ProductMedia";
import { Loader } from "../../../components/ui/Loader";
import { formatINR } from "../../../lib/format";
import { mediaPublicUrl } from "../../../services/cms/publishedCmsService";
import { deleteService, listAllServices, setServiceVisible, type Service } from "../../../services/services/serviceService";
import { FloatingNotice } from "../../components/FloatingNotice";
import { useActivityLog } from "../../hooks/useActivityLog";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { WhatsAppNumber } from "./WhatsAppNumber";

export const priceText = (s: Pick<Service, "price" | "priceFrom">) => (s.price === null ? "Price on enquiry" : `${s.priceFrom ? "From " : ""}${formatINR(s.price)}`);

/** Admin → Services: every service, with one-click buttons. */
export default function ServicesList() {
  const { logActivity } = useActivityLog();
  const { confirm, dialog } = useConfirmDialog();
  const [services, setServices] = useState<Service[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "good" | "bad"; error?: boolean } | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    listAllServices().then(setServices).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  // The row changes at once and goes back if the server refuses.
  const act = async (next: (rows: Service[]) => Service[], work: () => Promise<void>, done: string, tone: "good" | "bad", log: () => void) => {
    const before = services;
    setServices((rows) => rows && next(rows));
    try {
      await work();
      setNotice({ text: done, tone });
      log();
    } catch (err) {
      setServices(before);
      setNotice({ text: err instanceof Error ? err.message : "Something went wrong. Please try again", tone: "bad", error: true });
    }
  };
  const toggle = (s: Service) =>
    act((rows) => rows.map((r) => (r.id === s.id ? { ...r, visible: !s.visible } : r)), () => setServiceVisible(s.id, !s.visible), s.visible ? `${s.name} is hidden from the website` : `${s.name} is on the website`, "good",
      () => void logActivity(s.visible ? "service.hidden" : "service.shown", "service", s.id, { name: s.name }));
  const remove = async (s: Service) => {
    if (!(await confirm(`${s.name} will be removed for good. Enquiries already received stay. To take it off the website only, use Hide.`, { title: "Delete this service?", confirmLabel: "Delete service", cancelLabel: "Keep it" }))) return;
    await act((rows) => rows.filter((r) => r.id !== s.id), () => deleteService(s.id), `${s.name} deleted`, "bad", () => void logActivity("service.deleted", "service", s.id, { name: s.name }));
  };

  return (
    <div className="p-4 sm:p-6 lg:p-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[13.5px] uppercase">Services</h2>
          <p className="mt-1 text-[13px] text-steel-500">Customers see these on the website and send an enquiry</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WhatsAppNumber onDone={(text) => setNotice({ text, tone: "good" })} />
          <Link to="/admin/services/new" className="btn-dark inline-flex items-center gap-1.5 text-sm"><Plus className="h-4 w-4" aria-hidden /> Add service</Link>
        </div>
      </div>

      {failed && !services ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sale/40 bg-white p-4 text-[13.5px] text-sale">Couldn't load the services <button type="button" className={btnOutline} onClick={load}>Try again</button></div>
      ) : services === null ? (
        <Loader />
      ) : services.length === 0 ? (
        <div className="rounded-xl border border-line bg-white px-6 py-14 text-center">
          <p className="mb-4 text-[14px] text-steel-500">No services yet</p>
          <Link to="/admin/services/new" className="btn-dark inline-flex items-center gap-1.5 text-sm"><Plus className="h-4 w-4" aria-hidden /> Add your first service</Link>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-white">
          {services.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <ProductMedia src={s.images[0] && mediaPublicUrl(s.images[0])} alt="" icon="Wrench" className="h-14 w-14 shrink-0 rounded-lg border border-line" iconClassName="h-5 w-5" />
              <div className="min-w-0 flex-1">
                <div className="break-words text-[14.5px] font-semibold">{s.name}</div>
                <div className="mt-0.5 break-words text-[12.5px] text-steel-500">{[s.category, priceText(s)].filter(Boolean).join(" · ")}</div>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${s.visible ? "bg-emerald-100 text-emerald-800" : "bg-steel-100 text-steel-700"}`}>{s.visible ? "On website" : "Hidden"}</span>
              <div className="flex flex-wrap gap-2 max-lg:basis-full max-sm:grid max-sm:grid-cols-2">
                <Link to={`/admin/services/${s.id}`} className={btnOutline} aria-label={`Edit ${s.name}`}><Pencil className="h-4 w-4" aria-hidden /> Edit</Link>
                <a href={`/service/${s.slug}`} target="_blank" rel="noreferrer" className={btnOutline} aria-label={`Preview ${s.name}`}><Eye className="h-4 w-4" aria-hidden /> Preview</a>
                <button type="button" className={btnOutline} aria-label={`${s.visible ? "Hide" : "Show"} ${s.name}`} onClick={() => void toggle(s)}>{s.visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />} {s.visible ? "Hide" : "Show"}</button>
                <button type="button" className={btnDanger} aria-label={`Delete ${s.name}`} onClick={() => void remove(s)}><Trash2 className="h-4 w-4" aria-hidden /> Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {notice && <FloatingNotice tone={notice.tone} error={notice.error} onClose={() => setNotice(null)}>{notice.text}</FloatingNotice>}
      {dialog}
    </div>
  );
}
