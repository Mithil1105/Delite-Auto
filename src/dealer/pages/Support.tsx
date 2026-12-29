import { loadSupport } from "../lib/pageLoads";
import { useState, type FormEvent } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Check, Mail, MapPin, Minus, Phone } from "lucide-react";
import { SUPPORT_CATEGORIES, SUPPORT_PRIORITIES } from "../../../supabase/functions/_shared/dealer/types";
import { Pager } from "../../components/ui/Pager";
import { pageOf, pagesFor, usePaging } from "../../components/ui/usePaging";
import { useMe } from "../DealerShell";
import { dealerApi } from "../lib/dealerApi";
import { useDealerOrderRealtime } from "../lib/realtime";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_PRIORITY, SUPPORT_STATUS, type SupportCategory, type SupportPriority, type SupportRequest } from "../lib/support";
import { useDefaultSupportContact } from "../lib/supportContact";
import { ApiError } from "../lib/transport";
import { btnPrimary, ErrorState, formatDateTime, inputClass, labelClass, PageLoading, Spinner, useApi } from "../ui";
import { showFieldProblem } from "../../lib/fieldProblem";

const pill = "inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap";

/** Colour and icon of each priority button. Full class names, so Tailwind can see them. */
const PRIORITY_LOOK: Record<SupportPriority, { icon: typeof Minus; chip: string; picked: string; mark: string }> = {
  low: { icon: ArrowDown, chip: "bg-slate-100 text-slate-600", picked: "border-slate-500 bg-slate-50 ring-slate-500", mark: "bg-slate-500" },
  normal: { icon: Minus, chip: "bg-sky-100 text-sky-700", picked: "border-sky-600 bg-sky-50 ring-sky-600", mark: "bg-sky-600" },
  high: { icon: ArrowUp, chip: "bg-orange-100 text-orange-700", picked: "border-orange-500 bg-orange-50 ring-orange-500", mark: "bg-orange-500" },
  urgent: { icon: AlertTriangle, chip: "bg-red-100 text-red-700", picked: "border-red-600 bg-red-50 ring-red-600", mark: "bg-red-600" },
};

export function Support() {
  const { me } = useMe();
  const general = useDefaultSupportContact();
  const email = me.support?.email ?? general.email;
  const phone = me.support?.phone ?? general.phone;
  const history = useApi(loadSupport, []);
  useDealerOrderRealtime(me.dealer.id, history.reload);
  const [page, setPage] = useState(1);
  const requests = history.data?.requests ?? [];
  const totalPages = pagesFor(requests.length);
  const { go, listTop } = usePaging({ page, totalPages: history.data ? totalPages : null, setPage });
  const pager = { page, totalPages, onPage: go, summary: `${requests.length} requests · page ${page} of ${totalPages}` };

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Support</h1>
        <p className="text-[13.5px] text-steel-500">Tell us what went wrong and how urgent it is. Replies appear below and by email.</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <RequestForm phone={phone} onSent={() => { setPage(1); history.reload(); }} />

        <aside className="card-surface rounded-lg p-5 space-y-4 text-[14px]">
          <h2 className="font-semibold">Contact us directly</h2>
          <p className="text-[13px] text-steel-500"><strong className="text-ink">{me.support?.name ?? general.name}</strong> is your Delite contact for orders, pricing, deliveries and account changes.</p>
          <p className="flex items-center gap-3"><Mail className="w-4 h-4 shrink-0 text-steel-500" aria-hidden /><a className="underline break-all max-sm:py-2" href={`mailto:${email}`}>{email}</a></p>
          <p className="flex items-start gap-3"><Phone className="w-4 h-4 mt-1 shrink-0 text-steel-500" aria-hidden /><span><a className="inline-block underline max-sm:-my-2 max-sm:py-2" href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>{!me.support?.phone && <span className="block text-steel-500">{general.phoneAlt}</span>}</span></p>
          <p className="flex items-start gap-3 text-[13px]"><MapPin className="w-4 h-4 mt-0.5 shrink-0 text-steel-500" aria-hidden /><span>{general.address}</span></p>
        </aside>
      </div>

      <section aria-label="Your requests">
        <h2 className="font-semibold mb-2">Your requests</h2>
        {history.loading && !history.data && <PageLoading />}
        {history.error && <ErrorState error={history.error} onRetry={history.reload} />}
        {history.data && history.data.requests.length === 0 && <p className="text-[13.5px] text-steel-500">You haven't raised any requests yet.</p>}
        {listTop}
        <Pager className="mb-3" {...pager} />
        {requests.length > 0 && (
          <ul className="card-surface rounded-lg divide-y divide-line">
            {pageOf(requests, page).map((r) => <RequestItem key={r.id} request={r} />)}
          </ul>
        )}
        <Pager className="mt-4" {...pager} />
      </section>
    </div>
  );
}

function RequestForm({ phone, onSent }: { phone: string; onSent: () => void }) {
  const [category, setCategory] = useState<SupportCategory | "">("");
  const [priority, setPriority] = useState<SupportPriority>("normal");
  const [orderNumber, setOrderNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!category) return void showFieldProblem("sr-cat", "Choose a problem type.");
    if (subject.trim().length < 5) return void showFieldProblem("sr-subject", "Subject needs at least 5 characters.");
    if (description.trim().length < 20) return void showFieldProblem("sr-desc", "Please describe the problem in at least 20 characters.");
    setBusy(true);
    try {
      const { request } = await dealerApi.createSupportRequest({ category, priority, subject: subject.trim(), description: description.trim(), orderNumber: orderNumber.trim() || undefined });
      setCategory("");
      setPriority("normal");
      setOrderNumber("");
      setSubject("");
      setDescription("");
      setMsg({ ok: true, text: `Sent. Your request number is ${request.number}.` });
      onSent();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't send your request" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="card-surface rounded-lg p-5 space-y-4">
      <h2 className="font-semibold">Raise a request</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="sr-cat" className={labelClass}>Problem type</label>
          <select id="sr-cat" required value={category} onChange={(e) => setCategory(e.target.value as SupportCategory)} className={inputClass}>
            <option value="">Choose…</option>
            {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{SUPPORT_CATEGORY_LABELS[c]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="sr-order" className={labelClass}>Order number (optional)</label>
          <input id="sr-order" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="DLR-001234" maxLength={40} className={inputClass} />
        </div>
      </div>

      <fieldset>
        <legend className={labelClass}>Priority</legend>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {SUPPORT_PRIORITIES.map((p) => {
            const look = PRIORITY_LOOK[p];
            const picked = priority === p;
            return (
              <label key={p} className={`relative flex flex-col items-center text-center gap-2 cursor-pointer rounded-xl border px-3 py-4 transition-all duration-150 motion-reduce:transition-none has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${picked ? `ring-1 shadow-md ${look.picked}` : "border-line bg-white shadow-sm hover:-translate-y-0.5 hover:shadow-md hover:border-steel-400"}`}>
                <input type="radio" name="priority" value={p} checked={picked} onChange={() => setPriority(p)} className="sr-only" />
                {picked && <span className={`absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full text-white ${look.mark}`} aria-hidden><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>}
                <span className={`grid h-10 w-10 place-items-center rounded-full ${look.chip}`} aria-hidden><look.icon className="h-5 w-5" strokeWidth={2.5} /></span>
                <span className="text-[14px] font-semibold text-ink">{SUPPORT_PRIORITY[p].label}</span>
                <span className="text-[12px] text-steel-500 leading-snug">{SUPPORT_PRIORITY[p].hint}</span>
              </label>
            );
          })}
        </div>
        {priority === "urgent" && (
          <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-5 text-center">
            <div className="text-[13px] font-semibold text-red-700">Urgent? Please call us now. No form needed.</div>
            <a href={`tel:${phone.replace(/\s/g, "").split("/")[0]}`} className="mt-2 inline-flex items-center gap-2 font-display text-[22px] sm:text-[26px] text-red-700 hover:underline"><Phone className="h-6 w-6" aria-hidden /> {phone}</a>
            <div className="mt-2 text-[12.5px] text-steel-500">Prefer to write? <button type="button" className="underline max-sm:p-2" onClick={() => setPriority("high")}>Send a written request instead</button></div>
          </div>
        )}
      </fieldset>

      {priority !== "urgent" && (<>
      <div>
        <label htmlFor="sr-subject" className={labelClass}>Subject</label>
        <input id="sr-subject" required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Short summary of the problem" maxLength={120} className={inputClass} />
      </div>
      <div>
        <label htmlFor="sr-desc" className={labelClass}>What happened?</label>
        <textarea id="sr-desc" required value={description} onChange={(e) => setDescription(e.target.value)} rows={6} maxLength={4000} placeholder="What went wrong, which products or quantities, when it happened and what you expected." className={`${inputClass} h-auto py-2 leading-relaxed`} />
        <div className="text-right text-[11.5px] text-steel-500">{description.length} / 4000</div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}>{busy && <Spinner />} Send request</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-[13px] ${msg.ok ? "text-emerald-700" : "text-sale"}`}>{msg.text}</span>}
      </div>
      </>)}
    </form>
  );
}

function RequestItem({ request: r }: { request: SupportRequest }) {
  return (
    <li>
      <details>
        <summary className="flex flex-wrap items-center gap-2 p-4 cursor-pointer text-[13.5px]">
          <span className="font-mono text-[12px] text-steel-500">{r.number}</span>
          <span className="font-medium flex-1 min-w-[180px] break-words">{r.subject}</span>
          <span className={`${pill} ${SUPPORT_PRIORITY[r.priority].badge}`}>{SUPPORT_PRIORITY[r.priority].label}</span>
          <span className={`${pill} ${SUPPORT_STATUS[r.status].badge}`}>{SUPPORT_STATUS[r.status].label}</span>
          <span className="text-[12px] text-steel-500">{formatDateTime(r.createdAt)}</span>
        </summary>
        <div className="px-4 pb-4 space-y-2 text-[13.5px]">
          <p className="text-[12px] text-steel-500">{SUPPORT_CATEGORY_LABELS[r.category]}{r.orderNumber ? ` · Order ${r.orderNumber}` : ""}</p>
          <p className="whitespace-pre-line break-words">{r.description}</p>
          {r.reply && <div className="border-l-[3px] border-[var(--dealer-accent)] bg-steel-50 rounded-r px-3 py-2"><div className="text-[12px] font-semibold">Reply from Delite</div><p className="whitespace-pre-line break-words">{r.reply}</p></div>}
        </div>
      </details>
    </li>
  );
}
