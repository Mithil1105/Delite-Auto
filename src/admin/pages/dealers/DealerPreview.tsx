import { useState, type CSSProperties, type FormEvent } from "react";
import { ArrowLeft, Bell, ChevronDown, Search, ShoppingCart } from "lucide-react";
import type { CatalogProduct } from "../../../dealer/lib/dealerApi";
import { brandingImageUrl } from "../../../dealer/lib/media";
import { DEALER_NAV } from "../../../dealer/lib/nav";
import { ProductCard, REASONS, taxNote } from "../../../dealer/pages/Catalog";
import { btnOutline, EmptyState, ErrorState, inputClass, money, PageLoading, useApi } from "../../../dealer/ui";
import { adminDealers } from "./adminDealerApi";
import { Modal } from "./dealerAdminUi";
import { Gallery, useCatalogDetail } from "./ProductGallery";

const PAGE_SIZE = 12;
const MAX_SERVER_PAGES = 10;

/** Every product the dealer can see (including draft prices), so categories and search work like the portal. */
async function loadPreview(dealerId: string) {
  const first = await adminDealers.previewCatalog(dealerId, { page: 1, pageSize: 48 });
  const items = [...first.catalog.items];
  for (let page = 2; page <= Math.min(first.catalog.totalPages, MAX_SERVER_PAGES); page++) {
    items.push(...(await adminDealers.previewCatalog(dealerId, { page, pageSize: 48 })).catalog.items);
  }
  return { dealer: first.dealer, branding: first.branding, items };
}

/** Read-only copy of the dealer portal's "My Catalogue", using the portal's own product cards. */
export function PreviewModal({ dealerId, email, onClose }: { dealerId: string; email: string; onClose: () => void }) {
  const { data, error, loading, reload } = useApi(() => loadPreview(dealerId), [dealerId]);
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<CatalogProduct | null>(null);

  const accent = data?.branding?.accent_color ?? "#10148F";
  const logo = brandingImageUrl(data?.branding?.logo_path);
  const name = data?.dealer.displayName ?? "";
  const items = data?.items ?? [];
  const counts = new Map<string, number>();
  for (const p of items) for (const c of p.categories) counts.set(c, (counts.get(c) ?? 0) + 1);
  const categories = [...counts].sort(([a], [b]) => a.localeCompare(b));
  // The server does the searching, with the same rule as the dealer's own catalogue.
  const found = useApi(async () => (q ? { q, items: (await adminDealers.previewCatalog(dealerId, { q, page: 1, pageSize: 48 })).catalog.items } : null), [dealerId, q]);
  const searching = !!q && found.data?.q !== q && !found.error;
  const matches = (q ? (found.data?.q === q ? found.data.items : []) : items).filter((p) => !category || p.categories.includes(category));
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));

  const search = (e: FormEvent) => {
    e.preventDefault();
    setQ(draft.trim());
    setPage(1);
    setOpen(null);
  };
  const pickCategory = (c: string | null) => {
    setCategory(c);
    setPage(1);
  };
  const chip = (active: boolean) => `px-3.5 h-9 rounded-full text-[13px] border ${active ? "bg-ink text-white border-ink" : "bg-white border-line hover:bg-steel-50"}`;

  return (
    <Modal title="Preview as dealer (read-only)" onClose={onClose} size="full">
      <p className="text-[12.5px] bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-3">Preview only — this is what the dealer sees, <strong>including your unpublished draft prices</strong>. Orders can't be placed from here.</p>
      {loading && !data && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <div className="border border-line rounded-lg overflow-hidden bg-paper text-ink" style={{ "--dealer-accent": accent } as CSSProperties}>
          <div className="bg-white border-b border-line h-16 px-4 lg:px-6 flex items-center gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {logo ? <img src={logo} alt="" className="h-9 w-auto max-w-[120px] object-contain" /> : <span className="h-9 w-9 shrink-0 grid place-items-center rounded-md text-white font-display text-lg" style={{ background: accent }} aria-hidden>{name.charAt(0)}</span>}
              <span className="font-semibold truncate">{name}</span>
            </div>
            <form onSubmit={search} role="search" className="hidden md:flex flex-1 max-w-md ml-6 relative">
              <label htmlFor="pv-top-q" className="sr-only">Search your catalogue</label>
              <Search className="w-4 h-4 absolute left-3 top-3 text-steel-500" aria-hidden />
              <input id="pv-top-q" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search your catalogue" className="w-full h-10 pl-9 pr-3 border border-line rounded-md text-[14px] bg-paper focus:bg-white focus:outline-none focus:border-ink" />
            </form>
            <div className="ml-auto flex items-center gap-4 text-[13px]" aria-hidden>
              <Bell className="w-5 h-5" />
              <ShoppingCart className="w-5 h-5" />
              <span className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-full grid place-items-center text-white text-[12px] font-semibold" style={{ background: accent }}>{(email || name).charAt(0).toUpperCase()}</span>
                <span className="hidden sm:inline max-w-[180px] truncate">{email}</span>
                <ChevronDown className="w-3.5 h-3.5 text-steel-500" />
              </span>
            </div>
          </div>

          <div className="flex">
            <div className="hidden md:block w-56 shrink-0 bg-steel-50/60 border-r border-line py-4" aria-hidden>
              {DEALER_NAV.map((item) => (
                <div key={item.to} className={`flex items-center gap-3 px-5 py-2.5 text-[14px] border-l-[3px] ${item.to === "/catalog" ? "bg-white font-semibold border-[var(--dealer-accent)]" : "border-transparent text-steel-500"}`}>
                  <item.icon className="w-4 h-4" /> {item.label}
                </div>
              ))}
            </div>
            <div className="flex-1 min-w-0 p-4 sm:p-6 min-h-[420px]">
              {open ? (
                <PreviewProduct product={open} onBack={() => setOpen(null)} />
              ) : (
                <>
                  <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
                    <div>
                      <h3 className="font-display uppercase text-2xl font-semibold">My catalogue</h3>
                      <p className="text-[13.5px] text-steel-500">{matches.length} product{matches.length === 1 ? "" : "s"}{category ? ` in ${category}` : ""}{q ? ` matching “${q}”` : ""}</p>
                    </div>
                    <form onSubmit={search} role="search" className="flex gap-2 w-full sm:w-auto">
                      <label htmlFor="pv-q" className="sr-only">Search products or SKU</label>
                      <input id="pv-q" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search products or SKU" className={`${inputClass} sm:w-72`} />
                      <button type="submit" className={btnOutline} aria-label="Search"><Search className="w-4 h-4" /></button>
                    </form>
                  </div>
                  {categories.length > 1 && (
                    <div className="flex flex-wrap gap-2 mb-5">
                      <button type="button" aria-pressed={!category} onClick={() => pickCategory(null)} className={chip(!category)}>All</button>
                      {categories.map(([c, n]) => <button key={c} type="button" aria-pressed={c === category} onClick={() => pickCategory(c)} className={chip(c === category)}>{c} <span className="opacity-60">({n})</span></button>)}
                    </div>
                  )}
                  {items.length === 0 ? (
                    <EmptyState title="No products assigned yet">This dealer would currently see no products.</EmptyState>
                  ) : searching ? (
                    <PageLoading />
                  ) : found.error && q ? (
                    <ErrorState error={found.error} onRetry={found.reload} />
                  ) : matches.length === 0 ? (
                    <EmptyState title="No results">Nothing in this catalogue matches.</EmptyState>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((p) => <ProductCard key={p.templateId} product={p} onSelect={() => setOpen(p)} />)}
                    </div>
                  )}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between mt-6 text-[13px]">
                      <span className="text-steel-500">Page {page} of {totalPages}</span>
                      <div className="flex gap-2"><button type="button" className={btnOutline} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button type="button" className={btnOutline} disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button></div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="border-t border-line bg-white text-[12px] text-steel-500 px-6 py-3">Exclusive partner portal powered by Delite Auto</div>
        </div>
      )}
    </Modal>
  );
}

function PreviewProduct({ product, onBack }: { product: CatalogProduct; onBack: () => void }) {
  const detail = useCatalogDetail(product.templateId);
  return (
    <div>
      <button type="button" className="flex items-center gap-1.5 text-[13px] underline mb-4" onClick={onBack}><ArrowLeft className="w-3.5 h-3.5" aria-hidden /> Back to catalogue</button>
      <div className="grid gap-6 lg:grid-cols-2">
        <Gallery detail={detail} fallback={product.imageUrl} />
        <div className="space-y-3">
          <h3 className="text-[18px] font-semibold leading-snug">{product.name}</h3>
          {product.sku && <p className="text-[12.5px] text-steel-500">SKU {product.sku}</p>}
          <ul className="card-surface rounded-lg divide-y divide-line">
            {product.variants.map((v) => (
              <li key={v.variantId} className="flex flex-wrap justify-between gap-2 p-3 text-[13px]">
                <span>{v.attributes.length ? v.attributes.map((a) => a.value).join(", ") : "Standard"}</span>
                {v.pricePaise !== null ? <span className="price font-semibold">{money(v.pricePaise)} <span className="font-sans text-[11.5px] font-normal text-steel-500">{taxNote(v.taxBasis)}</span></span> : <span className="text-steel-500">{REASONS.no_price}</span>}
              </li>
            ))}
          </ul>
          {detail?.description && <p className="text-[13.5px] leading-relaxed whitespace-pre-line">{detail.description}</p>}
        </div>
      </div>
    </div>
  );
}
