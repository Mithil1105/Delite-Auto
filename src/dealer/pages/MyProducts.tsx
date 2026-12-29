import { loadProducts } from "../lib/pageLoads";
import { useCallback, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, Eye, ImagePlus, Pencil, Plus, RotateCw, Trash2, X } from "lucide-react";
import { rupeesToPaise } from "../../../supabase/functions/_shared/dealer/pricing";
import { GST_RATES } from "../../../supabase/functions/_shared/dealer/types";
import { Pager } from "../../components/ui/Pager";
import { SelectMenu } from "../../components/ui/SelectMenu";
import { pageOf, pagesFor, usePaging } from "../../components/ui/usePaging";
import { showFieldProblem } from "../../lib/fieldProblem";
import { ListingPreview } from "../components/ListingPreview";
import { RemoveProduct } from "../components/RemoveProduct";
import { dealerApi } from "../lib/dealerApi";
import { goneFromOdoo, MAX_PHOTOS, PRODUCT_STATUS, type ProductRequest, type ProductVehicle } from "../lib/productRequests";
import { liveProductUrl, onDealerDomain } from "../lib/portalHost";
import { useProductSelectOptions } from "../lib/productSelectOptions";
import { ApiError, isDealerPreview } from "../lib/transport";
import { usePhotoUploads, type PhotoItem } from "../lib/usePhotoUploads";
import { btnDanger, btnOutline, btnPrimary, EmptyState, ErrorState, formatDateTime, inputClass, labelClass, money, PageLoading, ProductThumb, Spinner, useApi } from "../ui";

const pill = "inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap";

/** The dealer's own words for each state: "archived" is Delite's word. */
function badgeOf(r: ProductRequest): { label: string; badge: string } {
  if (r.status === "archived" || goneFromOdoo(r)) return { label: "Removed", badge: PRODUCT_STATUS.archived.badge };
  if (r.removalReason) return { label: "Removal requested", badge: PRODUCT_STATUS.pending.badge };
  return r.status === "approved" && r.published ? { ...PRODUCT_STATUS.approved, label: "Live on Delite" } : PRODUCT_STATUS[r.status];
}

/** Products this dealer offers to sell on Delite. Nothing goes on the website until Delite approves it. */
export function MyProducts() {
  const { data, error, loading, reload } = useApi(loadProducts, []);
  const [form, setForm] = useState<{ request: ProductRequest | null } | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [shown, setShown] = useState<ProductRequest | null>(null);
  const [removing, setRemoving] = useState<ProductRequest | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const closeRemoving = useCallback(() => setRemoving(null), []);
  const closeShown = useCallback(() => setShown(null), []);
  const preview = isDealerPreview();
  const [page, setPage] = useState(1);
  const requests = data?.requests ?? [];
  const totalPages = pagesFor(requests.length);
  const { go, listTop } = usePaging({ page, totalPages: data ? totalPages : null, setPage });
  const pager = { page, totalPages, onPage: go, summary: `${requests.length} products · page ${page} of ${totalPages}` };

  const open = (request: ProductRequest | null) => {
    setSent(null);
    setForm({ request });
  };

  const cancelRemoval = async (r: ProductRequest) => {
    setSent(null);
    setProblem(null);
    try {
      await dealerApi.cancelProductRemoval(r.id);
      setSent(`${r.name} stays on Delite.`);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "That didn't work. Please try again");
    }
    reload();
  };

  return (
    <div className="max-w-5xl space-y-5">
      {form && <button type="button" onClick={() => setForm(null)} className={btnOutline}><ArrowLeft className="h-4 w-4" aria-hidden /> Back to My Products</button>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">My Products</h1>
          <p className="text-[13.5px] text-steel-500">Offer your own products for sale on Delite. We check each one before it goes on the website.</p>
        </div>
        {!form && !preview && <button type="button" onClick={() => open(null)} className={btnPrimary}><Plus className="w-4 h-4" aria-hidden /> Add product</button>}
      </div>

      {sent && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] text-emerald-800">{sent}</p>}
      {problem && <p role="alert" className="text-[13.5px] text-sale">{problem}</p>}
      {form && (
        <ProductForm
          key={form.request?.id ?? "new"}
          request={form.request}
          onCancel={() => setForm(null)}
          onSaved={(r) => {
            setForm(null);
            if (!form.request) setPage(1); // a new product is first in the list
            setSent(`${r.number} was sent to Delite for approval.`);
            reload();
          }}
        />
      )}

      {loading && !data && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.requests.length === 0 && !form && <EmptyState title="No products yet">Add a product and Delite will review it.</EmptyState>}
      {requests.length > 0 && !form && (
        <div>
        {listTop}
        <Pager className="mb-3" {...pager} />
        <ul className="space-y-3">
          {pageOf(requests, page).map((r) => (
            <li key={r.id} className="card-surface rounded-lg p-4 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2">
              <ProductThumb url={r.photos[0]?.url ?? null} name={r.name} className="w-16 h-16 sm:w-20 sm:h-20 sm:row-span-2" />
              <div className="min-w-0 space-y-1 text-[13.5px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[14.5px] break-words">{r.name}</span>
                  <span className={`${pill} ${badgeOf(r).badge}`}>{badgeOf(r).label}</span>
                </div>
                <p className="text-[12.5px] text-steel-500">{r.number} · Your price {money(r.dealerPricePaise)} · Quantity {r.quantity} · {formatDateTime(r.createdAt)}</p>
                {r.note && <p className="border-l-[3px] border-sale bg-steel-50 rounded-r px-3 py-2 whitespace-pre-line"><strong>Delite:</strong> {r.note}</p>}
              </div>
              <div className="flex flex-wrap gap-2 max-sm:col-span-2 max-sm:[&>*]:flex-1 max-sm:[&>*]:whitespace-nowrap max-sm:[&>*]:px-3 sm:col-start-2">
                {r.liveSlug
                  // The admin's copy of the portal and a dealer domain keep their own tab open.
                  ? <a href={liveProductUrl(r.liveSlug)} {...(preview || onDealerDomain() ? { target: "_blank", rel: "noreferrer" } : {})} className={btnOutline}><Eye className="h-4 w-4" aria-hidden /> Preview on Delite</a>
                  : <button type="button" onClick={() => setShown(r)} className={btnOutline}><Eye className="h-4 w-4" aria-hidden /> Preview</button>}
                {(r.status === "pending" || r.status === "changes_needed") && !preview && <button type="button" onClick={() => open(r)} className={btnOutline}><Pencil className="h-4 w-4" aria-hidden /> {r.status === "pending" ? "Edit" : "Edit and send again"}</button>}
                {!preview && (["pending", "changes_needed", "rejected"].includes(r.status) || (r.status === "approved" && !r.removalReason && !goneFromOdoo(r))) && (
                  <button type="button" onClick={() => { setSent(null); setProblem(null); setRemoving(r); }} className={btnDanger}><Trash2 className="h-4 w-4" aria-hidden /> {r.status === "approved" ? "Ask to remove" : "Delete"}</button>
                )}
                {!preview && r.status === "approved" && r.removalReason && !goneFromOdoo(r) && <button type="button" onClick={() => cancelRemoval(r)} className={btnOutline}>Cancel removal request</button>}
              </div>
            </li>
          ))}
        </ul>
        <Pager className="mt-4" {...pager} />
        </div>
      )}
      {removing && (
        <RemoveProduct
          request={removing}
          onClose={closeRemoving}
          onDone={(text) => {
            setRemoving(null);
            if (form?.request?.id === removing.id) setForm(null); // it was open for editing
            setSent(text);
            reload();
          }}
        />
      )}
      {shown && <ListingPreview onClose={closeShown} data={{ name: shown.name, description: shown.description, fits: shown.fits, vehicle: shown.vehicle, brand: shown.brandName, type: shown.typeName, typeId: shown.typeId, photos: shown.photos.flatMap((p) => (p.url ? [p.url] : [])) }} />}
    </div>
  );
}

/** Grey while it uploads, full colour once Delite has it. The cross cancels or removes just this photo. */
function PhotoTile({ photo: p, index, onRemove, onRetry }: { photo: PhotoItem; index: number; onRemove: () => void; onRetry: () => void }) {
  const [unreadable, setUnreadable] = useState(false);
  const busy = p.status === "waiting" || p.status === "uploading";
  const label = p.status === "waiting" ? (p.url ? "Waiting…" : "Preparing…") : p.progress >= 100 ? "Saving…" : `${p.progress}%`;
  return (
    <div className="w-24">
      <div className="relative h-24 w-24">
        <div className="relative h-full w-full overflow-hidden rounded-md border border-line bg-steel-50">
          {p.url && !unreadable && (
            <img src={p.url} alt={`Photo ${index + 1}`} onError={() => setUnreadable(true)} className={`h-full w-full object-contain transition-[filter,opacity] duration-700 motion-reduce:transition-none ${p.status === "done" ? "" : "opacity-60 grayscale"}`} />
          )}
          {busy && (
            <div role="progressbar" aria-label={`Uploading photo ${index + 1}`} aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100} aria-valuetext={label} className="absolute inset-x-0 bottom-0 bg-black/65 px-1.5 pb-1.5 pt-1 text-center text-[11px] font-semibold text-white">
              {label}
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/30"><div className="h-full rounded-full bg-white transition-[width] duration-200" style={{ width: `${p.progress}%` }} /></div>
            </div>
          )}
          {p.status === "failed" && <button type="button" onClick={onRetry} aria-label={`Try photo ${index + 1} again`} className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-sale py-1 text-[11px] font-semibold text-white"><RotateCw className="h-3 w-3" aria-hidden /> Try again</button>}
          {p.status === "done" && index === 0 && <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[11px] text-white">Main</span>}
        </div>
        <button type="button" onClick={onRemove} aria-label={`${busy ? "Cancel" : "Remove"} photo ${index + 1}`} title={busy ? "Cancel this upload" : "Remove this photo"} className="absolute -right-2 -top-2 grid h-8 w-8 sm:h-6 sm:w-6 place-items-center rounded-full bg-ink text-white"><X className="h-3.5 w-3.5" aria-hidden /></button>
      </div>
      {p.error && <p role="alert" className="mt-1 text-[11px] leading-tight text-sale">{p.error}</p>}
    </div>
  );
}

function ProductForm({ request, onSaved, onCancel }: { request: ProductRequest | null; onSaved: (r: ProductRequest) => void; onCancel: () => void }) {
  const options = useApi(() => dealerApi.productOptions(), []);
  const [v, setV] = useState({
    name: request?.name ?? "",
    description: request?.description ?? "",
    vehicle: (request?.vehicle ?? "") as ProductVehicle | "",
    // "other" = a brand Delite doesn't list yet, typed as text.
    brand: request?.brandId ? String(request.brandId) : request?.brandName ? "other" : "",
    brandName: request?.brandId ? "" : (request?.brandName ?? ""),
    type: request?.typeId ? String(request.typeId) : "",
    fits: request?.fits ?? "",
    price: request ? String(request.dealerPricePaise / 100) : "",
    gst: String(request?.gstRate ?? 18),
    hsn: request?.hsnCode ?? "",
    quantity: request ? String(request.quantity) : "",
    weight: request?.weightGrams ? String(request.weightGrams / 1000) : "",
    sku: request?.sku ?? "",
    barcode: request?.barcode ?? "",
  });
  const { photos, add, remove, retry, uploading } = usePhotoUploads(request?.photos ?? []);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof typeof v) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [key]: e.target.value }));

  const pick = (key: "vehicle" | "brand" | "type" | "gst") => (value: string) => setV((x) => ({ ...x, [key]: value }));
  const menus = useProductSelectOptions(options.data);
  const [previewing, setPreviewing] = useState(false);
  const closePreview = useCallback(() => setPreviewing(false), []);
  const nameIn = (list: { id: number; name: string }[] | undefined, id: string) => list?.find((o) => String(o.id) === id)?.name ?? null;

  const addPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    add([...(e.target.files ?? [])]);
    e.target.value = "";
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    const price = Number(v.price);
    const quantity = Number(v.quantity);
    const weight = v.weight.trim() ? Number(v.weight) : null;
    if (photos.length === 0) return void showFieldProblem("mp-photos", "Add at least one photo.");
    if (photos.some((p) => p.status === "failed")) return void setProblem("One photo did not upload. Try it again or remove it.");
    if (v.name.trim().length < 5) return void showFieldProblem("mp-name", "Product name needs at least 5 characters.");
    if (v.description.trim().length < 20) return void showFieldProblem("mp-desc", "Description needs at least 20 characters.");
    if (!v.vehicle) return void showFieldProblem("mp-vehicle", "Choose car, bike or both.");
    if (v.brand === "other" && !v.brandName.trim()) return void showFieldProblem("mp-brandname", "Type the brand name.");
    if (!v.price.trim() || !(price >= 1)) return void showFieldProblem("mp-price", "Enter your price in rupees.");
    if (!Number.isInteger(quantity) || quantity < 1) return void showFieldProblem("mp-qty", "Enter how many you have, as a whole number.");
    if (v.hsn.trim() && !/^\d{4,8}$/.test(v.hsn.trim())) return void showFieldProblem("mp-hsn", "HSN code must be 4 to 8 digits.");
    if (weight !== null && !(weight >= 0.001)) return void showFieldProblem("mp-weight", "Enter the weight in kilograms.");
    setBusy(true);
    try {
      const { request: saved } = await dealerApi.saveProductRequest({
        id: request?.id,
        name: v.name.trim(),
        description: v.description.trim(),
        vehicle: v.vehicle,
        brandId: v.brand && v.brand !== "other" ? Number(v.brand) : null,
        brandName: v.brand === "other" ? v.brandName.trim() : null,
        typeId: v.type ? Number(v.type) : null,
        fits: v.fits.trim() || null,
        dealerPricePaise: rupeesToPaise(price),
        gstRate: Number(v.gst),
        hsnCode: v.hsn.trim() || null,
        quantity,
        weightGrams: weight === null ? null : Math.round(weight * 1000),
        sku: v.sku.trim() || null,
        barcode: v.barcode.trim() || null,
        photos: photos.flatMap((p) => (p.path ? [p.path] : [])),
      });
      onSaved(saved);
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't send this product");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="card-surface rounded-lg p-4 sm:p-5 space-y-5">
      <h2 className="font-semibold">{request ? `Edit ${request.number}` : "Add a product"}</h2>
      {request?.note && <p className="border-l-[3px] border-sale bg-steel-50 rounded-r px-3 py-2 text-[13.5px] whitespace-pre-line"><strong>Delite asked:</strong> {request.note}</p>}

      <div>
        <span className={labelClass}>Photos (up to {MAX_PHOTOS}, the first is the main one)</span>
        <div className="flex flex-wrap gap-3 max-sm:gap-x-4 max-sm:gap-y-3 max-sm:pt-2">
          {photos.map((p, i) => <PhotoTile key={p.key} photo={p} index={i} onRemove={() => remove(p.key)} onRetry={() => retry(p.key)} />)}
          {photos.length < MAX_PHOTOS && (
            <label className="grid h-24 w-24 cursor-pointer place-items-center rounded-md border border-dashed border-steel-400 text-center text-[12px] text-steel-500 hover:bg-steel-50 has-[:focus-visible]:outline has-[:focus-visible]:outline-2">
              <span className="grid place-items-center gap-1"><ImagePlus className="h-5 w-5" aria-hidden />Add photo</span>
              <input id="mp-photos" type="file" accept="image/*" multiple onChange={addPhotos} className="sr-only" aria-label="Add photo" />
            </label>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="mp-name" className={labelClass}>Product name</label>
        <input id="mp-name" value={v.name} onChange={set("name")} maxLength={150} placeholder="e.g. Creta 2024 floor mats, set of 5, black" className={inputClass} />
      </div>
      <div>
        <label htmlFor="mp-desc" className={labelClass}>Description (shown to customers)</label>
        <textarea id="mp-desc" value={v.description} onChange={set("description")} rows={5} maxLength={4000} placeholder="Material, size, what is in the box, warranty." className={`${inputClass} h-auto py-2 leading-relaxed`} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="mp-vehicle" className={labelClass}>For</label>
          <SelectMenu id="mp-vehicle" label="For" value={v.vehicle} onChange={pick("vehicle")} options={menus.vehicles} placeholder="Car, bike or both" />
        </div>
        <div>
          <label htmlFor="mp-brand" className={labelClass}>Brand</label>
          <SelectMenu id="mp-brand" label="Brand" value={v.brand} onChange={pick("brand")} options={[...menus.brands, menus.otherBrand]} />
          {v.brand === "other" && <input id="mp-brandname" aria-label="Brand name" value={v.brandName} onChange={set("brandName")} maxLength={80} placeholder="Brand name" className={`${inputClass} mt-2`} />}
        </div>
        <div>
          <label htmlFor="mp-type" className={labelClass}>Product type</label>
          <SelectMenu id="mp-type" label="Product type" value={v.type} onChange={pick("type")} options={menus.types} />
        </div>
        <div>
          <label htmlFor="mp-price" className={labelClass}>Your price to Delite, before GST (₹)</label>
          <input id="mp-price" value={v.price} onChange={set("price")} inputMode="decimal" maxLength={10} className={inputClass} />
        </div>
        <div>
          <label htmlFor="mp-gst" className={labelClass}>GST rate</label>
          <SelectMenu id="mp-gst" label="GST rate" value={v.gst} onChange={pick("gst")} options={GST_RATES.map((g) => ({ value: String(g), label: `${g}%` }))} />
        </div>
        <div>
          <label htmlFor="mp-qty" className={labelClass}>Quantity you have</label>
          <input id="mp-qty" value={v.quantity} onChange={set("quantity")} inputMode="numeric" maxLength={7} className={inputClass} />
        </div>
      </div>
      {options.error && <p className="text-[12.5px] text-steel-500">The brand and type lists could not be loaded. <button type="button" onClick={options.reload} className="underline">Try again</button></p>}

      <div>
        <label htmlFor="mp-fits" className={labelClass}>Fits which vehicles (optional)</label>
        <input id="mp-fits" value={v.fits} onChange={set("fits")} maxLength={500} placeholder="e.g. Hyundai Creta 2020 to 2024" className={inputClass} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><label htmlFor="mp-hsn" className={labelClass}>HSN code (optional)</label><input id="mp-hsn" value={v.hsn} onChange={set("hsn")} inputMode="numeric" maxLength={8} className={inputClass} /></div>
        <div><label htmlFor="mp-weight" className={labelClass}>Weight in kg (optional)</label><input id="mp-weight" value={v.weight} onChange={set("weight")} inputMode="decimal" maxLength={8} className={inputClass} /></div>
        <div><label htmlFor="mp-sku" className={labelClass}>Your SKU (optional)</label><input id="mp-sku" value={v.sku} onChange={set("sku")} maxLength={60} className={inputClass} /></div>
        <div><label htmlFor="mp-barcode" className={labelClass}>Barcode (optional)</label><input id="mp-barcode" value={v.barcode} onChange={set("barcode")} maxLength={20} className={inputClass} /></div>
      </div>

      {problem && <p role="alert" className="text-[13.5px] text-sale">{problem}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy || uploading > 0} className={btnPrimary}>{busy && <Spinner />} {uploading > 0 ? `Uploading ${uploading} photo${uploading === 1 ? "" : "s"}…` : "Send for approval"}</button>
        <button type="button" onClick={() => setPreviewing(true)} className={btnOutline}><Eye className="h-4 w-4" aria-hidden /> Preview</button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnOutline}>Cancel</button>
      </div>
      {previewing && (
        <ListingPreview
          onClose={closePreview}
          data={{
            name: v.name,
            description: v.description,
            fits: v.fits,
            vehicle: v.vehicle || null,
            brand: v.brand === "other" ? v.brandName.trim() || null : nameIn(options.data?.brands, v.brand),
            type: nameIn(options.data?.types, v.type),
            typeId: v.type ? Number(v.type) : null,
            photos: photos.flatMap((p) => (p.url && p.status !== "failed" ? [p.url] : [])),
          }}
        />
      )}
    </form>
  );
}
