import { memo, useEffect, useMemo, useState } from "react";
import { ChevronRight, Heart, ImageOff, Minus, Plus, Share2 } from "lucide-react";
import clsx from "clsx";
import { PaymentMethods } from "../../components/product/PaymentMethods";
import { ProductMediaGallery } from "../../components/product/ProductMediaGallery";
import { TrustStrip } from "../../components/product/TrustStrip";
import { Dialog } from "../../components/ui/Dialog";
import { useLang } from "../../i18n/LanguageContext";
import { VEHICLE_LABELS, type ProductVehicle } from "../lib/productRequests";
import { NO_FILTERS, useShopPreview, type ShopFilters } from "../lib/useShopPreview";
import { ShopPreview, type PreviewActions } from "./ShopPreview";

export interface ListingPreviewData {
  name: string;
  description: string;
  fits: string | null;
  vehicle: ProductVehicle | null;
  brand: string | null;
  type: string | null;
  typeId: number | null;
  photos: string[];
}

/**
 * The product as a shopper would see it on Delite: its own page, laid out like src/pages/ProductDetail.tsx, and the
 * shop page with real products around it. Every control works, but only inside the preview: nothing can be bought.
 * On a computer it all fits without scrolling, so the description sits beside the photos instead of below them.
 * Redrawn only when the product itself changes: the form behind it redraws on every step of an upload.
 */
export const ListingPreview = memo(function ListingPreview({ data: d, onClose }: { data: ListingPreviewData; onClose: () => void }) {
  const [view, setView] = useState<"page" | "shop">("page");
  const shop = useShopPreview({ name: nameOf(d), vehicle: d.vehicle, typeId: d.typeId, brand: d.brand });
  const [liked, setLiked] = useState<ReadonlySet<string>>(new Set());
  const [inCart, setInCart] = useState(0);
  const [message, setMessage] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  const say = (text: string) => setMessage({ text });
  const actions: PreviewActions = {
    liked,
    like: (id) => setLiked((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    }),
    addToCart: (quantity) => {
      setInCart(inCart + quantity);
      say(`Added to cart (${inCart + quantity} in the cart). This is a preview, so nothing is really ordered.`);
    },
  };
  const goToShop = (filters: Partial<ShopFilters>) => {
    shop.change({ ...NO_FILTERS, ...filters });
    setView("shop");
  };
  const tab = (id: typeof view, text: string) => (
    <button type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`rounded-full px-4 py-2.5 sm:py-1.5 text-[13px] font-semibold transition-colors ${view === id ? "bg-ink text-white" : "text-steel-700 hover:text-ink"}`}>{text}</button>
  );
  return (
    <Dialog open onClose={onClose} title="Preview on Delite" size="full">
      <div className="flex flex-col lg:h-full lg:min-h-[470px]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-full bg-steel-100 p-1">{tab("page", "Product page")}{tab("shop", "In the shop")}</div>
          <p className="text-[12.5px] text-steel-500">Only a preview. Delite sets the selling price and may edit the details.</p>
        </div>
        {view === "page"
          ? <PageView d={d} actions={actions} say={say} goToShop={goToShop} />
          : <ShopPreview shop={shop} name={nameOf(d)} photo={d.photos[0] ?? null} eyebrow={d.brand ?? categoryOf(d)} price={<PriceLater />} actions={actions} onOpenMine={() => setView("page")} />}
      </div>
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-8 z-[95] flex justify-center">
        {message && <span className="rounded-xl bg-ink px-5 py-3 text-center text-[13.5px] font-medium text-white shadow-lift">{message.text}</span>}
      </div>
    </Dialog>
  );
}, (a, b) => a.onClose === b.onClose && JSON.stringify(a.data) === JSON.stringify(b.data));

const nameOf = (d: ListingPreviewData) => d.name.trim() || "Your product name";
/** The store shows Odoo's first category, and Car and Bike come first there. */
const categoryOf = (d: ListingPreviewData) => (d.vehicle ? (d.vehicle === "both" ? "Car" : VEHICLE_LABELS[d.vehicle]).toUpperCase() : (d.type ?? d.brand));
const PriceLater = () => <span className="whitespace-nowrap rounded-full border border-dashed border-steel-400 px-3 py-1 text-[12.5px] font-semibold text-steel-700">Price set by Delite</span>;
/** The photo takes the height that is left under the header, tabs and breadcrumb. */
const PHOTO_FRAME = "aspect-square max-h-[calc(95dvh-190px)] min-h-[300px]";
const LONG_TEXT = 260;

function PageView({ d, actions, say, goToShop }: { d: ListingPreviewData; actions: PreviewActions; say: (text: string) => void; goToShop: (filters: Partial<ShopFilters>) => void }) {
  const { t } = useLang();
  const [quantity, setQuantity] = useState(1);
  const [allText, setAllText] = useState(false);
  const category = categoryOf(d);
  const liked = actions.liked.has("mine");
  const media = useMemo(() => d.photos.map((src, i) => ({ id: String(i), type: "image" as const, src, alt: nameOf(d) })), [d]);
  // Approval adds "Fits" to the end of the description in Odoo; see productRequests.ts on the server.
  const description = [d.description.trim(), d.fits?.trim() && `Fits: ${d.fits.trim()}`].filter(Boolean).join("\n\n");
  const round = "grid h-10 w-10 sm:h-9 sm:w-9 place-items-center rounded-full border border-line transition hover:border-ink";
  const step = "grid h-full w-11 sm:w-9 place-items-center transition hover:bg-steel-100 disabled:opacity-40";
  const crumb = "max-sm:py-2 hover:text-ink hover:underline";
  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1">
      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-steel-500">
        <button type="button" onClick={() => goToShop({})} className={crumb}>{t("product.allProductsCrumb")}</button><ChevronRight className="h-3 w-3" aria-hidden />
        {category && <><button type="button" onClick={() => goToShop(d.vehicle ? { vehicle: d.vehicle === "both" ? "car" : d.vehicle } : { category: String(d.typeId ?? "") })} className={crumb}>{category}</button><ChevronRight className="h-3 w-3" aria-hidden /></>}
        <span className="text-ink">{nameOf(d)}</span>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:gap-8 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:gap-12">
        <div className="min-w-0">
          <ProductMediaGallery media={media} productName={nameOf(d)} frame={PHOTO_FRAME} fallback={<div className={`grid w-full place-items-center rounded-2xl border border-line bg-steel-50 text-steel-500 ${PHOTO_FRAME}`}><span className="grid place-items-center gap-2 text-[13px]"><ImageOff className="h-8 w-8" aria-hidden />No photo yet</span></div>} />
        </div>
        <div className="flex flex-col lg:min-h-0 lg:overflow-y-auto lg:pr-1 lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {category && <div className="mb-1.5 font-mono text-[11px] uppercase tracking-widish text-steel-500">{category}</div>}
              <h1 className="heading break-words text-2xl leading-tight sm:text-[28px]">{nameOf(d)}</h1>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" onClick={() => actions.like("mine")} aria-pressed={liked} aria-label="Save to wishlist" className={round}><Heart className={clsx("h-4 w-4", liked && "fill-sale text-sale")} aria-hidden /></button>
              <button type="button" onClick={() => say("Customers can share your product from here once it is live on Delite.")} aria-label="Share" className={round}><Share2 className="h-4 w-4" aria-hidden /></button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3"><PriceLater /><span className="text-[12.5px] text-steel-500">{t("product.noReviewsYet")}</span>
            <div className="ml-auto flex h-11 sm:h-9 w-fit items-center overflow-hidden rounded-full border border-line">
              <button type="button" onClick={() => setQuantity((n) => n - 1)} disabled={quantity === 1} aria-label="Fewer" className={step}><Minus className="h-3 w-3" aria-hidden /></button>
              <span aria-live="polite" className="w-7 text-center font-mono text-[13px]">{quantity}</span>
              <button type="button" onClick={() => setQuantity((n) => n + 1)} disabled={quantity === 99} aria-label="More" className={step}><Plus className="h-3 w-3" aria-hidden /></button>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2.5">
            <button type="button" onClick={() => actions.addToCart(quantity)} className="btn-pill-dark w-full justify-center !py-3">{t("product.addToCart")}</button>
            <button type="button" onClick={() => say("Customers go to checkout from here. This is a preview, so nothing is really ordered.")} className="btn-pill-gold relative w-full justify-center !py-3">{t("product.buyNow")}<PaymentMethods className="absolute right-4 top-1/2 hidden -translate-y-1/2 min-[381px]:flex" /></button>
            <TrustStrip />
          </div>
          <div className="mt-4 border-t border-line pt-3">
            <h3 className="heading mb-2 text-[18px] font-semibold text-brand-700">{t("product.descriptionTab")}</h3>
            <p className={clsx("break-words text-[14px] leading-relaxed text-ink/75", !allText && "line-clamp-4")}>{description || "Your description will show here."}</p>
            {description.length > LONG_TEXT && <button type="button" onClick={() => setAllText((v) => !v)} className="mt-1 max-sm:py-2.5 text-[13px] font-semibold underline">{allText ? "Show less" : "Read more"}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
