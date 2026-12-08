import { createContext, useContext } from "react";
import { dealerApi, type CatalogProduct, type CatalogVariant, type LineIssue } from "../lib/dealerApi";

/**
 * Adds to the dealer cart with the website's feedback (image flies to the cart, drawer opens), shown at
 * once while the server saves. Without `quantity`, adds what one click should: see quickAddQuantity.
 * Resolves to the quantity saved; rejects if the server refuses, after the drawer has taken it back.
 */
export type AddToDealerCart = (product: CatalogProduct, variant: CatalogVariant, quantity?: number) => Promise<number>;

export const DealerCartContext = createContext<AddToDealerCart | null>(null);

/** null outside the signed-in portal (e.g. the admin's read-only preview), where there is no cart. */
export function useDealerCart(): AddToDealerCart | null {
  return useContext(DealerCartContext);
}

/**
 * One click adds one step, like the website's one click adds one unit — except that a dealer line can
 * never sit under the product's minimum, so the first click brings it up to that.
 */
export function quickAddQuantity(variant: Pick<CatalogVariant, "minQty" | "qtyMultiple">, inCart: number): number {
  const step = variant.qtyMultiple || 1;
  const smallest = Math.ceil((variant.minQty || 1) / step) * step;
  return Math.max(inCart + step, smallest) - inCart;
}

/** Cart saves still on their way to the server (set by DealerCartProvider). */
export const cartSaves: { pending: Promise<unknown> | null } = { pending: null };

/** Reads the cart after any saves in flight, so a page opened right after a click shows that click. */
export function loadCart() {
  return cartSaves.pending ? cartSaves.pending.then(() => dealerApi.cart()) : dealerApi.cart();
}

export const ISSUE_TEXT: Record<LineIssue, string> = {
  out_of_stock: "Out of stock",
  not_assigned: "No longer in your catalogue",
  hidden: "No longer in your catalogue",
  not_orderable: "Can't be ordered right now",
  no_price: "No current price — can't be ordered",
  unavailable: "Currently unavailable",
  below_min: "Below the minimum order quantity",
  bad_multiple: "Quantity must be in whole packs",
  tax_unsupported: "Can't be priced right now — contact Delite",
};
