/**
 * What the cart UI (drawer, header button, "Added" bubble) needs from whoever owns the cart. The
 * website's CartProvider supplies it from localStorage; the dealer portal supplies it from the
 * dealer's server cart. Kept free of other imports on purpose: the dealer portal must not pull in the
 * website's Supabase client, auth or analytics just to show the same drawer.
 */
import { createContext, useContext } from "react";
import type { Product } from "../data/types";

export interface CartLine {
  product: Product;
  qty: number;
  /**
   * Which variant of `product` this line is for — `product.variants[n].id` (see
   * `src/data/types.ts#ProductVariant`, which itself carries the real `odooVariantId` once a
   * product is Odoo-backed — that is the authoritative purchase identity for a real Odoo product,
   * see Documentations MD/odoo-real-catalog.md, "Cart identity"). `undefined` means "the product
   * itself, no variant selected" (a single-variant or variant-less product). Cart-line identity is
   * `(product.id, variantId)` together, NOT just `product.id` — the same product with two
   * different variants selected is two separate lines, never collapsed into one.
   */
  variantId?: string;
  /** The selected variant's own label/price, captured at add-to-cart time — see `addToCart`. Absent when no variant was selected. */
  variantLabel?: string;
  variantPrice?: number;
  /** Quantity moves in steps of this and can't be lowered under `minQty`. Dealer orders only; both are 1 on the website. */
  qtyStep?: number;
  minQty?: number;
  /** Why this line needs a second look (price changed, no longer orderable). */
  note?: string;
}

/**
 * Fired on every "real" Add to Cart action (not Buy Now — see CartContext's `addToCart` options).
 * `id` is a monotonically increasing counter, not just `timestamp` — adding a second unit of the
 * SAME product within the same millisecond must still produce a distinct activity so consumers
 * (CartDrawer's highlight, MobileCartAddedIndicator's timer) can tell it apart from the previous
 * one and restart their own transient state instead of comparing cartCount, which wouldn't change
 * when the drawer just needs to re-highlight/re-scroll to an already-open state.
 */
export interface CartActivity {
  type: "item-added";
  productId: string;
  timestamp: number;
  id: number;
}

export interface CartView {
  lines: CartLine[];
  cartCount: number;
  removeLine: (productId: string, variantId?: string) => void;
  setQuantity: (productId: string, qty: number, variantId?: string) => void;
  isCartDrawerOpen: boolean;
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
  recentCartActivity: CartActivity | null;
}

/**
 * Deliberately not Tailwind's `md` (768px) — we specifically want iPad/tablet portrait to use
 * the drawer. Exported so CartDrawer/Header import this single source of truth rather than
 * re-declaring the query string. See Documentations MD/responsive-cart-drawer.md.
 */
export const CART_DRAWER_BREAKPOINT = "(min-width: 700px)";

export const CartViewContext = createContext<CartView | null>(null);

export function useCartView(): CartView {
  const ctx = useContext(CartViewContext);
  if (!ctx) throw new Error("useCartView must be used within a cart provider");
  return ctx;
}
