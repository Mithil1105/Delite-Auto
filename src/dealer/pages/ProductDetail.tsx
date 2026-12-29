import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { dealerApi, type CatalogProduct, type CatalogVariant, type ProductMediaItem } from "../lib/dealerApi";
import { templateIdFromSlug } from "../lib/slug";
import { ApiError } from "../lib/transport";
import { useDealerCart } from "../cart/cartActions";
import { btnPrimary, EmptyState, ErrorState, inputClass, money, PageLoading, ProductThumb, useApi } from "../ui";
import { ProductCard, REASONS, taxNote } from "./Catalog";
import { RequestNow } from "../components/RequestNow";

function priceAtQty(variant: CatalogVariant, qty: number): number | null {
  let price = variant.pricePaise;
  for (const t of variant.tiers) if (qty >= t.minQty) price = t.pricePaise;
  return price;
}

export function ProductDetail() {
  const { slug } = useParams();
  const id = templateIdFromSlug(slug);
  const { data, error, loading, reload } = useApi(() => (id ? dealerApi.product(id) : Promise.reject(new ApiError("NOT_FOUND", "Product not found"))), [id]);

  return (
    <div className="max-w-6xl">
      <Breadcrumbs product={data?.product} />
      {loading && <PageLoading />}
      {error && (
        error.code === "NOT_FOUND" ? (
          <EmptyState title="Product not found" action={<Link to="/catalog" className={btnPrimary}>Back to catalogue</Link>}>
            This product doesn't exist or isn't part of your catalogue.
          </EmptyState>
        ) : (
          <ErrorState error={error} onRetry={reload} />
        )
      )}
      {data && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-8 lg:gap-10 mb-10 items-start">
            {/* `media`/`related` fall back to [] — keeps this page from breaking against an older
                deployed dealer-portal function that hasn't shipped these fields yet. */}
            <Gallery media={data.product.media ?? []} name={data.product.name} />
            <DetailPanel product={data.product} />
          </div>

          {data.product.description && (
            <section className="max-w-3xl mb-8 pt-6 sm:mb-12 sm:pt-8 border-t border-line">
              <h2 className="text-lg font-semibold mb-3">Description</h2>
              <p className="text-[14.5px] text-steel-700 leading-relaxed whitespace-pre-line break-words">{data.product.description}</p>
            </section>
          )}

          {(data.related ?? []).length > 0 && (
            <section className="pt-8 border-t border-line">
              <h2 className="text-lg font-semibold mb-4">More products in your catalogue</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {data.related.map((p) => <ProductCard key={p.templateId} product={p} />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Breadcrumbs({ product }: { product?: CatalogProduct }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px] text-steel-500 mb-2 sm:mb-4 flex-wrap">
      <Link to="/catalog" className="hover:text-ink inline-flex max-sm:min-h-10 items-center gap-1">
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden /> My catalogue
      </Link>
      {product?.categories[0] && (
        <>
          <ChevronRight className="w-3 h-3" aria-hidden />
          <span>{product.categories[0]}</span>
        </>
      )}
      {product && (
        <>
          <ChevronRight className="w-3 h-3" aria-hidden />
          <span className="text-ink min-w-0 truncate max-w-[40ch]">{product.name}</span>
        </>
      )}
    </nav>
  );
}

/** Big selected image + clickable thumbnails + prev/next when there's more than one — falls back to
 * the shared initial-letter placeholder (never a broken image) when the gallery is empty or every
 * image fails to load. */
function Gallery({ media, name }: { media: ProductMediaItem[]; name: string }) {
  const [index, setIndex] = useState(0);
  const [failedIds, setFailedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setIndex(0);
    setFailedIds(new Set());
  }, [media]);

  const usable = media.filter((m) => !failedIds.has(m.id));
  const markFailed = (id: string) => setFailedIds((prev) => new Set(prev).add(id));

  if (usable.length === 0) {
    return <ProductThumb url={null} name={name} className="w-full aspect-square" />;
  }

  const activeIndex = Math.min(index, usable.length - 1);
  const active = usable[activeIndex];

  return (
    <div className="min-w-0" data-pdp-gallery>
      <div className="relative w-full aspect-square rounded-lg border border-line bg-white overflow-hidden">
        <img
          key={active.id}
          src={active.url}
          alt={active.alt}
          className="w-full h-full object-contain"
          onError={() => markFailed(active.id)}
        />
        {usable.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous image"
              onClick={() => setIndex((i) => (i - 1 + usable.length) % usable.length)}
              className="absolute left-2 top-1/2 -translate-y-1/2 grid place-items-center w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-white/90 border border-line hover:bg-white"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Next image"
              onClick={() => setIndex((i) => (i + 1) % usable.length)}
              className="absolute right-2 top-1/2 -translate-y-1/2 grid place-items-center w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-white/90 border border-line hover:bg-white"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
      {usable.length > 1 && (
        <div className="flex gap-2 mt-3 sm:flex-wrap max-sm:-mx-0.5 max-sm:overflow-x-auto max-sm:p-0.5 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Product images">
          {usable.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={i === activeIndex}
              aria-label={`Image ${i + 1} of ${usable.length}`}
              onClick={() => setIndex(i)}
              className={`w-16 h-16 rounded-md border overflow-hidden shrink-0 ${i === activeIndex ? "border-ink ring-1 ring-ink" : "border-line hover:border-steel-400"}`}
            >
              <img src={m.url} alt={m.alt} className="w-full h-full object-contain bg-white" onError={() => markFailed(m.id)} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Name, category, dealer price (+ tax basis), a variant selector when there's more than one
 * variant, a quantity stepper and Add to cart — no "Buy Now" and no public ratings, which don't
 * exist in the dealer engine. */
function DetailPanel({ product }: { product: CatalogProduct }) {
  const addToCart = useDealerCart();
  const navigate = useNavigate();
  const variants = product.variants;

  const [variantId, setVariantId] = useState<number | undefined>(variants.length === 1 ? variants[0].variantId : undefined);
  useEffect(() => {
    setVariantId(variants.length === 1 ? variants[0].variantId : undefined);
  }, [product.templateId]);

  const selected = variants.find((v) => v.variantId === variantId);
  const [qty, setQty] = useState(selected?.minQty ?? 1);
  useEffect(() => {
    setQty(selected?.minQty ?? 1);
  }, [variantId, selected?.minQty, selected?.qtyMultiple]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const step = selected?.qtyMultiple ?? 1;
  const unit = selected ? priceAtQty(selected, qty) : null;

  const add = () => {
    if (!selected || !addToCart) return;
    setMsg({ ok: true, text: "Added to your cart" });
    addToCart(product, selected, qty).then(
      (total) => setMsg({ ok: true, text: `Added — ${total} in your cart` }),
      (err) => setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't add to cart" })
    );
  };

  return (
    <div className="flex flex-col min-w-0">
      {product.categories[0] && (
        <div className="font-mono text-[11px] uppercase tracking-widest text-steel-500 mb-1.5">{product.categories[0]}</div>
      )}
      <h1 className="text-2xl font-semibold leading-tight mb-1 break-words">{product.name}</h1>
      {product.sku && <p className="text-[12.5px] text-steel-500">SKU {product.sku}</p>}

      <div className="mt-4 pt-4 border-t border-line">
        {unit !== null ? (
          <div className="price font-semibold text-[22px]">
            {money(unit)} <span className="font-sans text-[12px] font-normal text-steel-500">{taxNote(selected?.taxBasis ?? null)}</span>
          </div>
        ) : variants.length > 1 && !selected ? (
          <div className="text-[13px] text-steel-500">Select an option to see your price</div>
        ) : (
          <div className="text-[13px] text-steel-500">{REASONS.no_price}</div>
        )}
        {selected?.publicPricePaise != null && (
          <div className="text-[11.5px] text-steel-500 mt-1">Reference: <s>{money(selected.publicPricePaise)}</s></div>
        )}
        {selected && selected.tiers.length > 1 && <div className="text-[12px] text-emerald-700 mt-1">Volume pricing available</div>}
      </div>

      {variants.length > 1 && (
        <div className="mt-4 pt-4 border-t border-line">
          <label htmlFor="variant-select" className="text-[13px] font-semibold mb-2 block">Select an option</label>
          <select
            id="variant-select"
            value={variantId ?? ""}
            onChange={(e) => setVariantId(e.target.value ? Number(e.target.value) : undefined)}
            className={inputClass}
          >
            <option value="" disabled>Choose an option</option>
            {variants.map((v) => (
              <option key={v.variantId} value={v.variantId} disabled={!v.orderable}>
                {v.attributes.length ? v.attributes.map((a) => `${a.attribute}: ${a.value}`).join(", ") : v.name}
                {!v.orderable ? ` (${REASONS[v.unavailableReason ?? "unavailable"]})` : ""}
              </option>
            ))}
          </select>
          {!selected && <p className="text-[12px] text-sale mt-1.5">Choose an option to continue</p>}
        </div>
      )}

      {selected && selected.tiers.length > 1 && (
        <table className="mt-4 text-[12.5px] w-full max-w-xs">
          <caption className="sr-only">Volume pricing</caption>
          <thead><tr className="text-left text-steel-500"><th className="font-medium pr-4">Quantity</th><th className="font-medium">Price each</th></tr></thead>
          <tbody>
            {selected.tiers.map((t, i) => (
              <tr key={t.minQty} className={priceAtQty(selected, qty) === t.pricePaise ? "font-semibold" : ""}>
                <td className="pr-4">{t.minQty}{selected.tiers[i + 1] ? `–${selected.tiers[i + 1].minQty - 1}` : "+"}</td>
                <td className="price">{money(t.pricePaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selected?.orderable && (
        // The website's product-page buttons: a pill stepper, then two full-width buttons.
        <div className="mt-5 pt-5 border-t border-line flex flex-col gap-3">
          <div className="flex h-11 sm:h-9 w-fit items-center overflow-hidden rounded-full border border-line bg-white" role="group" aria-label="Quantity">
            <button type="button" className="grid h-full w-12 sm:w-9 place-items-center transition-colors hover:bg-steel-50 active:bg-steel-100 disabled:opacity-40" aria-label="Decrease quantity" disabled={qty - step < selected.minQty} onClick={() => setQty((q) => q - step)}><Minus className="w-3 h-3" /></button>
            <span className="min-w-8 px-1 text-center font-mono text-[13px]" aria-live="polite">{qty}</span>
            <button type="button" className="grid h-full w-12 sm:w-9 place-items-center transition-colors hover:bg-steel-50 active:bg-steel-100" aria-label="Increase quantity" onClick={() => setQty((q) => q + step)}><Plus className="w-3 h-3" /></button>
          </div>
          <button type="button" onClick={add} className="btn-pill-dark w-full !py-3.5">Add to Cart</button>
          <RequestNow key={`${product.templateId}-${selected.variantId}`} product={product} variant={selected} quantity={qty} />
          {msg?.ok && <button type="button" onClick={() => navigate("/cart")} className="self-start max-sm:min-h-10 text-[13px] underline inline-flex items-center gap-1"><Check className="w-4 h-4" aria-hidden /> View cart</button>}
        </div>
      )}
      {selected?.orderable && (selected.minQty > 1 || step > 1) && (
        <p className="text-[12px] text-steel-500 mt-1.5">Min {selected.minQty}{step > 1 ? `, in packs of ${step}` : ""}</p>
      )}

      {variants.length === 1 && !variants[0].orderable && (
        <p className="mt-5 pt-5 border-t border-line text-[12.5px] text-amber-700">{REASONS[variants[0].unavailableReason ?? "unavailable"]}</p>
      )}

      {/* An enquiry is still possible when the product can't be added to the cart. */}
      {!selected?.orderable && (
        <div className="mt-3">
          <RequestNow key={product.templateId} product={product} variant={selected} quantity={qty} />
        </div>
      )}

      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-[12.5px] ${msg.ok ? "text-emerald-700" : "text-sale"}`}>{msg.text}</p>}
    </div>
  );
}
