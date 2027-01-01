import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Eye, ImagePlus, Plus, X } from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { btnOutline, inputClass } from "../../../dealer/ui";
import { PageLoader } from "../../../components/ui/Loader";
import { showFieldProblem } from "../../../lib/fieldProblem";
import { mediaPublicUrl } from "../../../services/cms/publishedCmsService";
import { getService, listAllServices, saveService, type Service, type ServiceInput } from "../../../services/services/serviceService";
import { AdminMediaPicker } from "../../components/AdminMediaPicker";
import { FloatingNotice } from "../../components/FloatingNotice";
import { useActivityLog } from "../../hooks/useActivityLog";
import { useUnsavedChangesGuard } from "../../hooks/useUnsavedChangesGuard";

const MAX_PHOTOS = 8;
const MAX_ROWS = 20;

interface Form {
  name: string;
  category: string;
  price: string;
  priceFrom: boolean;
  description: string;
  images: string[];
  details: { label: string; value: string }[];
  optionsLabel: string;
  options: string;
  visible: boolean;
}

const EMPTY: Form = { name: "", category: "", price: "", priceFrom: false, description: "", images: [], details: [], optionsLabel: "", options: "", visible: true };

const toForm = (s: Service): Form => ({
  name: s.name, category: s.category ?? "", price: s.price === null ? "" : String(s.price), priceFrom: s.priceFrom, description: s.description,
  images: s.images, details: s.details, optionsLabel: s.optionsLabel ?? "", options: s.options.join("\n"), visible: s.visible,
});

/** What the form means, or the first field that is wrong. */
export function readServiceForm(f: Form): { input: ServiceInput } | { field: string; message: string } {
  const name = f.name.trim();
  if (!name) return { field: "service-name", message: "Enter the service name" };
  const priceText = f.price.replace(/[₹,\s]/g, "");
  const price = priceText ? Number(priceText) : null;
  if (price !== null && !(/^\d{1,8}(\.\d{1,2})?$/.test(priceText) && price > 0)) return { field: "service-price", message: "Enter a price above 0, or leave it empty" };
  const half = f.details.findIndex((d) => !d.label.trim() !== !d.value.trim());
  if (half >= 0) return { field: `service-detail-${half}-${f.details[half].label.trim() ? "value" : "label"}`, message: "Fill in both boxes, or remove this line" };
  const options = [...new Set(f.options.split("\n").map((o) => o.trim()).filter(Boolean))];
  if (options.length > 40) return { field: "service-options", message: "Up to 40 choices" };
  if (options.some((o) => o.length > 100)) return { field: "service-options", message: "Each choice can have up to 100 letters" };
  return {
    input: {
      name, price, options, category: f.category.trim() || null, priceFrom: f.priceFrom, description: f.description.trim(), images: f.images, visible: f.visible,
      details: f.details.map((d) => ({ label: d.label.trim(), value: d.value.trim() })).filter((d) => d.label), optionsLabel: f.optionsLabel.trim() || null,
    },
  };
}

/** Admin → Services → Add or Edit. */
export default function ServiceEditor() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const { user } = useAuth();
  const { logActivity } = useActivityLog();
  const [form, setForm] = useState<Form>(EMPTY);
  const [saved, setSaved] = useState<Service | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "failed">(isNew ? "ready" : "loading");
  const [again, setAgain] = useState(0);
  const [categories, setCategories] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved ? toForm(saved) : EMPTY);
  const guard = useUnsavedChangesGuard(dirty);

  useEffect(() => {
    listAllServices().then((all) => setCategories([...new Set(all.flatMap((s) => (s.category ? [s.category] : [])))].sort())).catch(() => {});
  }, []);
  useEffect(() => {
    // Straight after the first save the page already holds this service.
    if (isNew || saved?.id === id) return;
    let cancelled = false;
    setState("loading");
    getService({ id })
      .then((s) => {
        if (cancelled) return;
        if (s) {
          setSaved(s);
          setForm(toForm(s));
        }
        setState(s ? "ready" : "missing");
      })
      .catch(() => !cancelled && setState("failed"));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, again]);

  const change = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const setDetail = (i: number, patch: Partial<Form["details"][number]>) => change({ details: form.details.map((d, n) => (n === i ? { ...d, ...patch } : d)) });
  const movePhoto = (i: number, by: number) => {
    const images = [...form.images];
    [images[i], images[i + by]] = [images[i + by], images[i]];
    change({ images });
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !user) return;
    const read = readServiceForm(form);
    if ("field" in read) return void showFieldProblem(read.field, read.message);
    setBusy(true);
    try {
      const service = await saveService(read.input, isNew ? null : id, user.id);
      setSaved(service);
      setForm(toForm(service));
      setNotice({ text: service.visible ? "Saved. It is on the website" : "Saved. It is hidden from the website" });
      void logActivity(isNew ? "service.created" : "service.updated", "service", service.id, { name: service.name });
      if (isNew) navigate(`/admin/services/${service.id}`, { replace: true });
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "Couldn't save the service. Please try again", error: true });
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading") return <PageLoader />;
  if (state !== "ready") {
    return (
      <div className="flex flex-wrap items-center gap-3 p-6 text-[14px] lg:p-10">
        {state === "missing" ? "This service doesn't exist any more" : "Couldn't load this service"}
        {state === "failed" && <button type="button" className={btnOutline} onClick={() => setAgain((n) => n + 1)}>Try again</button>}
        <Link to="/admin/services" className={btnOutline}>All services</Link>
      </div>
    );
  }

  const label = "block text-[13px] font-semibold mb-1.5";
  const hint = "mt-1.5 text-[12.5px] text-steel-500";
  const card = "card-surface space-y-4 p-4 sm:p-5";
  const small = "grid h-9 w-9 max-lg:h-10 max-lg:w-10 place-items-center rounded-md border border-line bg-white hover:bg-steel-50 disabled:opacity-40";

  return (
    <form noValidate onSubmit={save} className="p-4 sm:p-6 lg:p-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/admin/services" className={btnOutline}><ArrowLeft className="h-4 w-4" aria-hidden /> Back</Link>
          <h2 className="font-display text-[13.5px] uppercase">{isNew ? "Add service" : "Edit service"}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {saved && <a href={`/service/${saved.slug}`} target="_blank" rel="noreferrer" className={btnOutline}><Eye className="h-4 w-4" aria-hidden /> Preview</a>}
          <button type="submit" disabled={busy || !dirty} className="btn-dark text-sm">{busy ? "Saving" : isNew ? "Save service" : "Save changes"}</button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <section className={card}>
            <div>
              <label htmlFor="service-name" className={label}>Service name</label>
              <input id="service-name" className={inputClass} maxLength={150} placeholder="For example: Full car ceramic coating" value={form.name} onChange={(e) => change({ name: e.target.value })} />
            </div>
            <div>
              <label htmlFor="service-description" className={label}>Description</label>
              <textarea id="service-description" rows={7} maxLength={5000} className={`${inputClass} !h-auto py-2.5`} placeholder="What is included, how long it takes, what the customer should bring" value={form.description} onChange={(e) => change({ description: e.target.value })} />
            </div>
          </section>

          <section className={card}>
            <div>
              <h3 className={label}>Photos</h3>
              <p className="text-[12.5px] text-steel-500">The first photo is the main one. Up to {MAX_PHOTOS}</p>
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {form.images.map((path, i) => (
                <li key={path} className="min-w-0">
                  <img src={mediaPublicUrl(path)} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded-lg border border-line bg-white object-contain" />
                  <div className="mt-2 flex justify-center gap-1.5">
                    <button type="button" className={small} disabled={i === 0} aria-label={`Move photo ${i + 1} left`} onClick={() => movePhoto(i, -1)}><ArrowLeft className="h-4 w-4" aria-hidden /></button>
                    <button type="button" className={small} disabled={i === form.images.length - 1} aria-label={`Move photo ${i + 1} right`} onClick={() => movePhoto(i, 1)}><ArrowRight className="h-4 w-4" aria-hidden /></button>
                    <button type="button" className={`${small} text-sale`} aria-label={`Remove photo ${i + 1}`} onClick={() => change({ images: form.images.filter((p) => p !== path) })}><X className="h-4 w-4" aria-hidden /></button>
                  </div>
                </li>
              ))}
              {form.images.length < MAX_PHOTOS && (
                <li>
                  <button type="button" onClick={() => setPicking(true)} className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-steel-300 text-[13px] font-semibold text-steel-700 hover:border-ink hover:text-ink"><ImagePlus className="h-6 w-6" aria-hidden /> Add photo</button>
                </li>
              )}
            </ul>
          </section>

          <section className={card}>
            <h3 className={label}>Details</h3>
            {form.details.map((d, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2">
                <div><input id={`service-detail-${i}-label`} aria-label={`Detail ${i + 1} name`} maxLength={60} placeholder="Time needed" className={inputClass} value={d.label} onChange={(e) => setDetail(i, { label: e.target.value })} /></div>
                <div><input id={`service-detail-${i}-value`} aria-label={`Detail ${i + 1} text`} maxLength={150} placeholder="3 hours" className={inputClass} value={d.value} onChange={(e) => setDetail(i, { value: e.target.value })} /></div>
                <button type="button" className={`${small} !h-10 !w-10 text-sale`} aria-label={`Remove detail ${i + 1}`} onClick={() => change({ details: form.details.filter((_, n) => n !== i) })}><X className="h-4 w-4" aria-hidden /></button>
              </div>
            ))}
            {form.details.length < MAX_ROWS && <button type="button" className={btnOutline} onClick={() => change({ details: [...form.details, { label: "", value: "" }] })}><Plus className="h-4 w-4" aria-hidden /> Add detail</button>}
          </section>
        </div>

        <div className="min-w-0 space-y-5">
          <section className={card}>
            <label className="flex cursor-pointer items-center justify-between gap-3 text-[13.5px] font-semibold">
              Show on website
              <input type="checkbox" className="h-5 w-5 accent-emerald-600" checked={form.visible} onChange={(e) => change({ visible: e.target.checked })} />
            </label>
            <div>
              <label htmlFor="service-price" className={label}>Price (₹)</label>
              <input id="service-price" inputMode="decimal" maxLength={14} className={inputClass} placeholder="1500" value={form.price} onChange={(e) => change({ price: e.target.value.replace(/[^\d.,]/g, "") })} />
              <p className={hint}>Leave it empty to show “Price on enquiry”</p>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px]">
              <input type="checkbox" className="h-4 w-4" checked={form.priceFrom} disabled={!form.price.trim()} onChange={(e) => change({ priceFrom: e.target.checked })} />
              This is the starting price
            </label>
            <div>
              <label htmlFor="service-category" className={label}>Category</label>
              <input id="service-category" list="service-categories" maxLength={60} className={inputClass} placeholder="For example: Detailing" value={form.category} onChange={(e) => change({ category: e.target.value })} />
              <datalist id="service-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
          </section>

          <section className={card}>
            <h3 className="text-[13px] font-semibold">Choices for the customer</h3>
            <div>
              <label htmlFor="service-options-label" className={label}>Question</label>
              <input id="service-options-label" maxLength={60} className={inputClass} placeholder="Select car type" value={form.optionsLabel} onChange={(e) => change({ optionsLabel: e.target.value })} />
            </div>
            <div>
              <label htmlFor="service-options" className={label}>Choices, one on each line</label>
              <textarea id="service-options" rows={4} className={`${inputClass} !h-auto py-2.5`} placeholder={"Hatchback\nSedan\nSUV"} value={form.options} onChange={(e) => change({ options: e.target.value })} />
              <p className={hint}>Leave it empty if there is nothing to choose</p>
            </div>
          </section>
        </div>
      </div>

      <AdminMediaPicker
        open={picking}
        onClose={() => setPicking(false)}
        onSelect={(path) => {
          if (!form.images.includes(path)) change({ images: [...form.images, path] });
          setPicking(false);
        }}
      />
      {notice && <FloatingNotice tone={notice.error ? "bad" : "good"} error={notice.error} onClose={() => setNotice(null)}>{notice.text}</FloatingNotice>}
      {guard}
    </form>
  );
}
