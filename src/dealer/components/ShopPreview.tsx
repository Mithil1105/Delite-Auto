import { useMemo, useState, type ReactNode } from "react";
import { Bike, Car, ChevronRight, Heart, ImageOff, LayoutGrid, SlidersHorizontal, Star } from "lucide-react";
import clsx from "clsx";
import { SelectMenu, type SelectOption } from "../../components/ui/SelectMenu";
import type { Product } from "../../data/types";
import { useLang } from "../../i18n/LanguageContext";
import { formatINR } from "../../lib/format";
import { sentenceCase } from "../../lib/listing/format";
import { buildPriceBands } from "../../lib/listing/priceBands";
import { productRequiresSelection } from "../../lib/recommendations/variants";
import { useReviewStat } from "../../lib/reviews/reviewStats";
import type { ProductSort } from "../../services/catalog/types";
import { logoSources } from "../lib/productSelectOptions";
import { NO_FILTERS, type ShopFilters, type ShopPreviewState } from "../lib/useShopPreview";
import { PageLoading } from "../ui";

/** The preview's own cart and wishlist. Nothing in it touches the real ones. */
export interface PreviewActions {
  liked: ReadonlySet<string>;
  like: (id: string) => void;
  addToCart: (quantity: number) => void;
}

const MINE = "mine";

/** The store's product card (components/product/ProductCard.tsx) for the preview. Keep the two alike. */
function Card({ id, image, name, eyebrow, price, rating, action, open, actions, mine = false }: { id: string; image: string | null | undefined; name: string; eyebrow: string | null | undefined; price: ReactNode; rating?: ReactNode; action: ReactNode; open: (className: string, content: ReactNode, label?: string) => ReactNode; actions: PreviewActions; mine?: boolean }) {
  const { t } = useLang();
  const [failed, setFailed] = useState(false);
  const liked = actions.liked.has(id);
  return (
    <div data-mine={mine || undefined} className={clsx("relative flex flex-col rounded-2xl border bg-white shadow-card lg:min-h-0", mine ? "border-[#c2410c] ring-2 ring-[#c2410c]/25 max-sm:order-first" : "border-line")}>
      {mine && <span className="absolute -top-3 left-4 z-10 rounded-full bg-[#c2410c] px-3 py-1 text-[11px] font-semibold text-white">Your product</span>}
      <div className="relative aspect-square overflow-hidden rounded-t-2xl bg-white lg:aspect-auto lg:min-h-0 lg:flex-1">
        {open("absolute inset-0 block h-full w-full", image && !failed ? <img src={image} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-contain" /> : <span className="grid h-full w-full place-items-center bg-steel-50 text-steel-500"><ImageOff className="h-7 w-7" aria-hidden /></span>, name)}
        <button type="button" onClick={() => actions.like(id)} aria-pressed={liked} aria-label={`Save ${name}`} className="absolute right-3 top-3 max-sm:right-2 max-sm:top-2 grid h-10 w-10 sm:h-8 sm:w-8 place-items-center rounded-full bg-white/90 transition hover:bg-white"><Heart className={clsx("h-4 w-4", liked && "fill-sale text-sale")} aria-hidden /></button>
      </div>
      <div className="flex min-w-0 shrink-0 flex-col gap-1.5 p-4">
        {eyebrow && <div className="[@media(min-width:1024px)_and_(max-height:740px)]:hidden truncate font-mono text-[11px] uppercase tracking-widish text-steel-500">{eyebrow}</div>}
        {open("line-clamp-2 min-h-[2.75em] text-left text-[15px] font-semibold leading-snug hover:underline", name)}
        {/* On a short laptop screen the rating and price share a line, which leaves room for the photo. */}
        <div className="flex flex-col gap-1.5 [@media(min-width:1024px)_and_(max-height:740px)]:flex-row-reverse [@media(min-width:1024px)_and_(max-height:740px)]:items-center [@media(min-width:1024px)_and_(max-height:740px)]:justify-between">
        <div className="flex items-center gap-1 text-[11.5px] text-steel-500">{rating ?? <><Star className="h-3.5 w-3.5 text-line" aria-hidden />{t("product.noReviewsYet")}</>}</div>
        <div className="flex h-7 items-center">{price}</div>
        </div>
        {action}
      </div>
    </div>
  );
}

const cardButton = "mt-1 w-full justify-center !py-2.5";

function RealCard({ product: p, actions }: { product: Product; actions: PreviewActions }) {
  const { t } = useLang();
  const stat = useReviewStat(p.odooId);
  // Delite's own products open on the real website, in a new tab so the form behind is not lost.
  const link = (className: string, content: ReactNode, label?: string) => <a href={`/product/${p.slug}`} target="_blank" rel="noreferrer" aria-label={label} className={className}>{content}</a>;
  return (
    <Card
      id={p.id}
      image={p.primaryImage}
      name={p.name}
      eyebrow={p.brand?.name ?? p.categories?.[0]?.name}
      price={<span className="price text-[15px] font-bold">{formatINR(p.price)}</span>}
      rating={stat?.average && stat.count ? <><Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden /><span className="text-[12.5px] font-semibold text-ink">{stat.average.toFixed(1)}</span>({stat.count})</> : undefined}
      open={link}
      actions={actions}
      action={
        p.purchasable === false ? <button type="button" disabled className={`btn-pill-outline ${cardButton} opacity-50`}>{t("shop.outOfStock")}</button>
        : productRequiresSelection(p) ? link(`btn-pill-outline ${cardButton}`, t("cart.selectOptions"))
        : <button type="button" onClick={() => actions.addToCart(1)} className={`btn-pill-dark ${cardButton}`}>{t("product.addToCart")}</button>
      }
    />
  );
}

/** The shop page a customer browses, with the dealer's product in its place between Delite's real ones. */
export function ShopPreview({ shop, name, photo, eyebrow, price, actions, onOpenMine }: { shop: ShopPreviewState; name: string; photo: string | null; eyebrow: string | null; price: ReactNode; actions: PreviewActions; onOpenMine: () => void }) {
  const { t } = useLang();
  const { filters: f, change, categories } = shop;
  const [filtersOpen, setFiltersOpen] = useState(false);

  const menus = useMemo(() => {
    const rows = (role: string, all: string): SelectOption[] => [{ value: "", label: all, icon: <LayoutGrid className="h-4 w-4" /> }, ...categories.filter((c) => c.role === role && c.odooId).map((c) => ({ value: String(c.odooId), label: role === "brand" ? c.name : sentenceCase(c.name), logos: c.imageUrl ? logoSources(c.imageUrl) : [] }))];
    return { types: rows("other", t("shop.all")), brands: rows("brand", t("shop.allBrands")), prices: buildPriceBands(t).map((b) => ({ value: b.key, label: b.label })) };
  }, [categories, t]);

  const vehicleName = f.vehicle && (f.vehicle === "car" ? t("shop.car") : t("shop.bike"));
  const title = (f.category && menus.types.find((o) => o.value === f.category)?.label) || vehicleName || t("shop.shopAllTitle");
  const active = [f.vehicle, f.category, f.brand, f.stock, f.price === "any" ? "" : f.price].filter(Boolean).length;
  const clear = () => change({ ...NO_FILTERS, sort: f.sort });
  const menu = (id: string, label: string, value: string, options: SelectOption[], part: (v: string) => Partial<ShopFilters>) => (
    <div className="min-w-0">
      <div className="mb-1 text-[12px] font-semibold text-steel-700">{label}</div>
      <SelectMenu id={id} label={label} value={value} options={options} onChange={(v) => change(part(v))} />
    </div>
  );

  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-steel-500"><button type="button" onClick={clear} className="max-sm:py-2 hover:text-ink hover:underline">{t("product.allProductsCrumb")}</button><ChevronRight className="h-3 w-3" aria-hidden /><span className="text-ink">{title}</span></div>
          <h1 className="heading text-2xl leading-tight">{title} <span aria-live="polite" className="ml-1 font-sans text-[13px] font-normal normal-case tracking-normal text-steel-500">{!shop.loading && !shop.failed && t("shop.productsCount", { count: shop.total })}</span></h1>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)} className={clsx("inline-flex h-10 shrink-0 items-center gap-2 rounded-md border px-4 text-[14px] font-medium transition-colors", filtersOpen ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink")}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden />{t("shop.filterToggle")}{active > 0 && <span className={clsx("grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px]", filtersOpen ? "bg-white text-ink" : "bg-ink text-white")}>{active}</span>}
          </button>
          <SelectMenu id="sp-sort" label={t("shop.sortByLabel")} value={f.sort} onChange={(v) => change({ sort: v as ProductSort })} className="min-w-0 flex-1 sm:w-52 sm:flex-none" options={[
            { value: "relevance", label: t("shop.sortRelevance") },
            { value: "price-asc", label: t("shop.sortPriceAsc") },
            { value: "price-desc", label: t("shop.sortPriceDesc") },
            { value: "name", label: t("shop.sortName") },
          ]} />
        </div>
      </div>

      {filtersOpen && (
        <div className="mb-3 grid grid-cols-2 items-end gap-3 rounded-xl border border-line bg-steel-50 p-3 md:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
          {menu("sp-vehicle", t("shop.vehicleType"), f.vehicle, [{ value: "", label: t("shop.all"), icon: <LayoutGrid className="h-4 w-4" /> }, { value: "car", label: t("shop.car"), icon: <Car className="h-4 w-4" /> }, { value: "bike", label: t("shop.bike"), icon: <Bike className="h-4 w-4" /> }], (v) => ({ vehicle: v as ShopFilters["vehicle"] }))}
          {menu("sp-type", t("shop.categoryType"), f.category, menus.types, (v) => ({ category: v }))}
          {menu("sp-brand", t("shop.brand"), f.brand, menus.brands, (v) => ({ brand: v }))}
          {menu("sp-price", t("shop.priceRange"), f.price, menus.prices, (v) => ({ price: v }))}
          {menu("sp-stock", t("shop.availability"), f.stock, [{ value: "", label: t("shop.all") }, { value: "in", label: t("shop.inStock") }, { value: "out", label: t("shop.outOfStock") }], (v) => ({ stock: v as ShopFilters["stock"] }))}
          <button type="button" onClick={clear} disabled={active === 0} className="h-10 px-2 text-[13px] font-semibold underline underline-offset-2 disabled:opacity-40">{t("shop.clearFilters")}</button>
        </div>
      )}

      {shop.loading ? (
        <div className="grid flex-1 place-items-center"><PageLoading /></div>
      ) : shop.items.length === 0 ? (
        <div className="grid flex-1 place-content-center justify-items-center gap-3 py-16 text-center">
          <p className="text-[14px] text-steel-500">{t("shop.noMatchTitle")}</p>
          <button type="button" onClick={clear} className="btn-pill-dark">{t("shop.clearFilters")}</button>
        </div>
      ) : (
        <div className={clsx("grid grid-cols-1 gap-5 pt-3 transition-opacity duration-150 sm:grid-cols-2 lg:min-h-0 lg:flex-1 lg:grid-cols-4 lg:grid-rows-[minmax(0,1fr)]", shop.changing && "pointer-events-none opacity-50")} aria-busy={shop.changing}>
          {shop.items.map((i) => i.mine ? (
            <Card key={MINE} mine id={MINE} image={photo} name={name} eyebrow={eyebrow} price={price} actions={actions}
              open={(className, content, label) => <button type="button" onClick={onOpenMine} aria-label={label} className={className}>{content}</button>}
              action={<button type="button" onClick={() => actions.addToCart(1)} className={`btn-pill-dark ${cardButton}`}>{t("product.addToCart")}</button>} />
          ) : <RealCard key={i.product.id} product={i.product} actions={actions} />)}
        </div>
      )}

      <div className="mt-3 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px]">
        <p className="text-steel-500">
          {shop.failed ? <>Delite's other products could not be loaded. <button type="button" onClick={shop.retry} className="font-semibold text-ink underline">Try again</button></>
          : shop.loading ? null
          : shop.minePage === null ? "Your product does not match these filters."
          : shop.minePage !== shop.page ? <button type="button" onClick={() => shop.setPage(shop.minePage!)} className="font-semibold text-ink underline">Show my product</button> : null}
        </p>
        {!shop.loading && shop.pages > 1 && (
          <div className="flex items-center gap-1 font-medium">
            <button type="button" onClick={() => shop.setPage(shop.page - 1)} disabled={shop.page === 1} className="h-10 sm:h-9 rounded-md px-3 hover:bg-steel-100 disabled:opacity-40">{t("shop.paginationPrev")}</button>
            <span className="px-2 tabular-nums">{shop.page} / {shop.pages}</span>
            <button type="button" onClick={() => shop.setPage(shop.page + 1)} disabled={shop.page >= shop.pages} className="h-10 sm:h-9 rounded-md px-3 hover:bg-steel-100 disabled:opacity-40">{t("shop.paginationNext")}</button>
          </div>
        )}
      </div>
    </div>
  );
}
