import { useEffect, useRef, useState } from "react";
import { MessageCircle, Phone, X } from "lucide-react";
import { btnOutline, formatDateTime } from "../../../dealer/ui";
import { Loader } from "../../../components/ui/Loader";
import { Pager } from "../../../components/ui/Pager";
import { LIST_PAGE_SIZE } from "../../../components/ui/usePaging";
import { listEnquiries, setEnquiryStatus, type EnquiryStatus, type ServiceEnquiry } from "../../../services/services/serviceService";
import { FloatingNotice } from "../../components/FloatingNotice";
import { phoneCards } from "../../components/phone";
import { useActivityLog } from "../../hooks/useActivityLog";
import { STALE_LIST } from "../../hooks/useListLoad";

const STATUS: Record<EnquiryStatus, { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-red-100 text-red-800" },
  in_progress: { label: "In progress", cls: "bg-amber-100 text-amber-900" },
  resolved: { label: "Done", cls: "bg-emerald-100 text-emerald-800" },
  archived: { label: "Archived", cls: "bg-steel-100 text-steel-700" },
};
const FILTERS: (EnquiryStatus | "all")[] = ["new", "in_progress", "resolved", "archived", "all"];

function Chip({ status }: { status: EnquiryStatus }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${STATUS[status].cls}`}>{STATUS[status].label}</span>;
}

/** Admin → Services → Enquiries: what customers asked for. */
export default function ServiceEnquiries() {
  const { logActivity } = useActivityLog();
  const [filter, setFilter] = useState<EnquiryStatus | "all">("new");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: ServiceEnquiry[]; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<ServiceEnquiry | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const latest = useRef(0);

  const load = async (quiet = false) => {
    const mine = ++latest.current;
    if (!quiet) setBusy(true);
    setFailed(false);
    try {
      const next = await listEnquiries(filter, page, LIST_PAGE_SIZE);
      if (mine !== latest.current) return;
      const pages = Math.max(1, Math.ceil(next.total / LIST_PAGE_SIZE));
      if (next.rows.length === 0 && page > 1) return setPage(Math.min(page - 1, pages));
      setData(next);
    } catch {
      if (mine === latest.current) setFailed(true);
    } finally {
      if (mine === latest.current) setBusy(false);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, page]);

  const mark = async (row: ServiceEnquiry, status: EnquiryStatus) => {
    setOpen(null);
    // The row changes or leaves at once; the quiet load after it puts back anything the server refused.
    setData((d) => d && { ...d, rows: filter === "all" ? d.rows.map((r) => (r.id === row.id ? { ...r, status } : r)) : d.rows.filter((r) => r.id !== row.id) });
    try {
      await setEnquiryStatus(row.id, status);
      setNotice({ text: `${row.name} moved to ${STATUS[status].label}` });
      void logActivity("service_enquiry.status_changed", "service_enquiry", row.id, { status });
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "Couldn't change the status. Please try again", error: true });
    }
    void load(true);
  };

  const pager = data && <Pager page={page} totalPages={Math.ceil(data.total / LIST_PAGE_SIZE)} onPage={setPage} summary={`${data.total} enquiries`} className="my-3" />;

  return (
    <div className="p-4 sm:p-6 lg:p-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-display text-[13.5px] uppercase">Service enquiries</h2>
        <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => { setPage(1); setFilter(f); }}
              className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold max-lg:min-h-10 ${filter === f ? "border-ink bg-ink text-white" : "border-line bg-white text-steel-700 hover:border-ink"}`}
            >
              {f === "all" ? "All" : STATUS[f].label}
            </button>
          ))}
        </div>
      </div>

      {failed && <div role="alert" className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-sale/40 bg-white p-3 text-[13.5px] text-sale">Couldn't load the enquiries <button type="button" className={btnOutline} onClick={() => void load()}>Try again</button></div>}
      {pager}
      {data === null ? (
        !failed && <Loader />
      ) : data.rows.length === 0 ? (
        <div className={`rounded-xl border border-line bg-white px-6 py-14 text-center text-[14px] text-steel-500 ${busy ? STALE_LIST : ""}`}>{filter === "all" ? "No enquiries yet" : `No enquiries under ${STATUS[filter].label}`}</div>
      ) : (
        <div className={`overflow-hidden rounded-xl border border-line bg-white transition-opacity duration-150 ${busy ? STALE_LIST : ""}`} aria-busy={busy}>
          <table className={`w-full text-[13px] ${phoneCards}`}>
            <thead>
              <tr className="border-b border-line bg-steel-50 text-left text-[11px] uppercase tracking-wide text-steel-500">
                {["Customer", "Mobile", "Service", "Status", "Received", ""].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-b-0">
                  <td data-title className="break-words p-3 font-semibold">{r.name}</td>
                  <td data-label="Mobile" className="whitespace-nowrap p-3">{r.phone}</td>
                  <td data-label="Service" className="p-3">{r.service_name}{r.option ? ` · ${r.option}` : ""}</td>
                  <td data-label="Status" className="p-3"><Chip status={r.status} /></td>
                  <td data-label="Received" className="p-3 text-steel-500">{formatDateTime(r.created_at)}</td>
                  <td className="p-3 md:text-right"><button type="button" className={`${btnOutline} max-md:w-full`} aria-label={`View enquiry from ${r.name}`} onClick={() => setOpen(r)}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pager}

      {open && <EnquiryWindow row={open} onClose={() => setOpen(null)} onMark={(status) => void mark(open, status)} />}
      {notice && <FloatingNotice tone={notice.error ? "bad" : "good"} error={notice.error} onClose={() => setNotice(null)}>{notice.text}</FloatingNotice>}
    </div>
  );
}

function EnquiryWindow({ row, onClose, onMark }: { row: ServiceEnquiry; onClose: () => void; onMark: (status: EnquiryStatus) => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const facts: [string, string | null][] = [["Service", row.service_name], ["Choice", row.option], ["Mobile", row.phone], ["Email", row.email], ["Vehicle", row.vehicle], ["Received", formatDateTime(row.created_at)]];
  const hello = `Hello ${row.name}, this is Delite Auto. You asked about ${row.service_name}.`;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="service-enquiry-title" className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded-2xl bg-white shadow-lift">
        <div className="flex items-center justify-between gap-3 border-b border-line py-2.5 pl-5 pr-3">
          <h3 id="service-enquiry-title" className="min-w-0 flex-1 break-words text-[16px] font-semibold">{row.name}</h3>
          <Chip status={row.status} />
          <button ref={closeButton} type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-steel-100"><X className="h-4 w-4" aria-hidden /></button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 py-4">
          <dl>
            {facts.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-line/70 py-2 text-[13.5px]"><dt className="text-steel-500">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>
            ))}
          </dl>
          {row.message && <p className="mt-4 whitespace-pre-wrap break-words text-[14px]">{row.message}</p>}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <a href={`tel:${row.phone}`} className={btnOutline}><Phone className="h-4 w-4" aria-hidden /> Call</a>
            <a href={`https://wa.me/${row.phone.replace(/\D/g, "")}?text=${encodeURIComponent(hello)}`} target="_blank" rel="noreferrer" className={`${btnOutline} !border-[#128c4b] !bg-[#128c4b] !text-white hover:brightness-95`}><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-line px-5 py-3 sm:flex sm:flex-wrap">
          {(["new", "in_progress", "resolved", "archived"] as const).filter((s) => s !== row.status).map((s) => (
            <button key={s} type="button" className={btnOutline} onClick={() => onMark(s)}>{s === "archived" ? "Archive" : `Mark as ${STATUS[s].label.toLowerCase()}`}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
