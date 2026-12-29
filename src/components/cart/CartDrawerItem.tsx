import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { Minus, Plus } from "lucide-react";
import clsx from "clsx";
import type { Product } from "../../data/types";
import { ProductMedia } from "../product/ProductMedia";
import { productImages } from "../../lib/productImages";
import { brandBySlug } from "../../data/brands";
import { useCartView } from "../../context/cartView";
import { useLang } from "../../i18n/LanguageContext";

/**
 * One cart-drawer line. The metadata row (brand today) is deliberately its own block, separate
 * from name/price/qty — colour/vehicle/model/year/fitment (once the Product model carries them)
 * slot in there without touching the rest of the layout. See
 * Documentations MD/responsive-cart-drawer.md.
 */
interface CartDrawerItemProps {
  product: Product;
  qty: number;
  highlighted?: boolean;
  /** Which purchased variant this line is for — see `CartLine.variantId` in CartContext.tsx. */
  variantId?: string;
  /** Captured at add-to-cart time (CartContext's `addToCart`) — shown when present instead of the bare product name/price. */
  variantLabel?: string;
  variantPrice?: number;
  qtyStep?: number;
  minQty?: number;
  note?: string;
  /** Where the image and name lead. */
  href: string;
  formatPrice: (rupees: number) => string;
}

export const CartDrawerItem = forwardRef<HTMLDivElement, CartDrawerItemProps>(
  function CartDrawerItem({ product, qty, highlighted = false, variantId, variantLabel, variantPrice, qtyStep = 1, minQty = 1, note, href, formatPrice }, ref) {
    const { setQuantity, removeLine } = useCartView();
    const { t } = useLang();
    // `brandBySlug` resolves the local mock catalog's static brand list; real Odoo products carry
    // their brand as `product.brand` (a real category id/name pair) instead — see
    // Documentations MD/odoo-real-catalog.md.
    const brandName = brandBySlug(product.brandSlug)?.name ?? product.brand?.name;
    const imageSrc = product.primaryImage ?? productImages[product.id];
    const unitPrice = variantPrice ?? product.price;
    // Going to zero removes the line; stopping part-way under the minimum isn't possible.
    const lower = qty - qtyStep;
    const cannotLower = lower > 0 && lower < minQty;

    return (
      <div
        ref={ref}
        className={clsx("flex gap-3 py-4 px-5 transition-colors", highlighted && "animate-cartHighlight motion-reduce:animate-none")}
      >
        <Link to={href} className="shrink-0">
          <ProductMedia src={imageSrc} alt={product.name} icon={product.icon} className="w-20 h-20 rounded-xl border border-line" iconClassName="w-7 h-7" />
        </Link>
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Metadata row — brand today; colour/vehicle/model/fitment land here later without a
              layout change. */}
          {brandName && <span className="font-mono text-[10.5px] uppercase tracking-widish text-steel-500">{brandName}</span>}
          <Link to={href} className="font-semibold text-[13.5px] leading-snug hover:text-brand-700 transition-colors line-clamp-2">
            {product.name}
          </Link>
          {variantLabel && <span className="text-[11.5px] text-steel-500 mt-0.5">{variantLabel}</span>}
          {note && <span className="text-[11.5px] text-sale mt-0.5">{note}</span>}

          <div className="mt-auto flex items-end justify-between gap-2 pt-2">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center border border-line rounded-md w-fit">
                <button
                  type="button"
                  onClick={() => setQuantity(product.id, Math.max(0, lower), variantId)}
                  disabled={cannotLower}
                  className="w-9 h-9 sm:w-7 sm:h-7 grid place-items-center hover:bg-steel-50 disabled:opacity-40"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="min-w-6 px-0.5 text-center font-mono text-[12.5px]">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQuantity(product.id, qty + qtyStep, variantId)}
                  className="w-9 h-9 sm:w-7 sm:h-7 grid place-items-center hover:bg-steel-50"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <button type="button" onClick={() => removeLine(product.id, variantId)} className="tap w-fit text-[11.5px] font-medium text-steel-500 hover:text-sale transition-colors text-left">
                {t("cart.remove")}
              </button>
            </div>
            <span className="price text-[14px] font-semibold shrink-0">{formatPrice(unitPrice * qty)}</span>
          </div>
        </div>
      </div>
    );
  }
);
