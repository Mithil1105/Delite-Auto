import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CartDrawer } from "../../components/cart/CartDrawer";
import { CART_DRAWER_BREAKPOINT, CartViewContext, type CartActivity, type CartLine, type CartView } from "../../context/cartView";
import type { Product } from "../../data/types";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { LanguageProvider } from "../../i18n/LanguageContext";
import { FLY_TO_CART_MS, flyToCart } from "../../lib/motion/flyToCart";
import { dealerApi, onCartQuote, type CatalogProduct, type CatalogVariant, type Quote, type QuoteLine } from "../lib/dealerApi";
import { productPath } from "../lib/slug";
import { ApiError, onDataChanged } from "../lib/transport";
import { money } from "../ui";
import { cartSaves, DealerCartContext, ISSUE_TEXT, loadCart, quickAddQuantity, type AddToDealerCart } from "./cartActions";

const cartProductId = (templateId: number | null, variantId: number) => (templateId === null ? `v${variantId}` : `d${templateId}`);
const formatRupees = (rupees: number) => money(Math.round(rupees * 100));
const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

type LineSource = Pick<QuoteLine, "variantId" | "templateId" | "sku" | "name" | "unitPricePaise" | "minQty" | "qtyMultiple" | "imageUrl" | "attributes" | "issues" | "priceChanged" | "previousPricePaise">;

/** What the catalogue already tells us about a line, to show it before the server has answered. */
function previewLine(product: CatalogProduct, variant: CatalogVariant, quantity: number): CartLine {
  const unitPricePaise = variant.tiers.reduce((price, tier) => (quantity >= tier.minQty ? tier.pricePaise : price), variant.pricePaise);
  const { variantId, sku, minQty, qtyMultiple, attributes } = variant;
  return toCartLine({ variantId, sku, minQty, qtyMultiple, attributes, unitPricePaise, templateId: product.templateId, name: product.name, imageUrl: product.imageUrl, issues: [], priceChanged: false, previousPricePaise: null }, quantity);
}

/** A server quote line in the shape the website's drawer draws. */
function toCartLine(l: LineSource, quantity: number): CartLine {
  const unit = (l.unitPricePaise ?? 0) / 100;
  const notes = [...new Set(l.issues.map((i) => ISSUE_TEXT[i]))];
  if (l.priceChanged && l.previousPricePaise !== null) notes.push(`Price changed, was ${money(l.previousPricePaise)}`);
  return {
    product: {
      id: cartProductId(l.templateId, l.variantId),
      slug: "",
      name: l.name,
      price: unit,
      icon: "Package",
      // The drawer's small line above the name: the website puts the brand there.
      brand: l.sku ? { id: 0, name: `SKU ${l.sku}` } : null,
      primaryImage: l.imageUrl ?? undefined,
      odooId: l.templateId ?? undefined,
    } as Product,
    qty: quantity,
    variantId: String(l.variantId),
    variantLabel: l.attributes.map((a) => `${a.attribute}: ${a.value}`).join(", ") || undefined,
    variantPrice: unit,
    qtyStep: l.qtyMultiple,
    minQty: l.minQty,
    note: notes.join(" · ") || undefined,
  };
}

/**
 * The website's cart (drawer, header button, fly-to-cart, "Added" bubble) running on the dealer's
 * server cart: dealer prices, order minimums and the portal's own checkout. Every cart answer from the
 * server arrives through onCartQuote, so the drawer, the badge and the cart pages stay the same.
 */
export function DealerCartProvider({ children, initialLines, onLineCount }: { children: ReactNode; initialLines: number; onLineCount: (n: number) => void }) {
  const navigate = useNavigate();
  const isDrawerBreakpoint = useMediaQuery(CART_DRAWER_BREAKPOINT);
  /** undefined until the first answer; null once an order has emptied the cart. */
  const [quote, setQuote] = useState<Quote | null | undefined>(initialLines > 0 ? undefined : null);
  const [overrides, setOverrides] = useState<ReadonlyMap<number, number>>(new Map());
  /** Lines added just now that no server answer holds yet. */
  const [added, setAdded] = useState<ReadonlyMap<number, CartLine>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [openRaw, setOpenRaw] = useState(false);
  const [activity, setActivity] = useState<CartActivity | null>(null);
  const activityId = useRef(0);
  const openTimer = useRef<number | undefined>(undefined);
  // Writes go to the server one at a time, in click order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const wanted = useRef(new Map<number, number>());
  const lastChange = useRef(new Map<number, symbol>());
  const newLines = useRef(new Map<number, CartLine>());
  const latest = useRef(quote);

  useEffect(
    () =>
      onCartQuote((next) => {
        latest.current = next;
        setQuote(next);
        onLineCount(next?.lines.length ?? 0);
      }),
    [onLineCount]
  );
  const refresh = useCallback(() => {
    loadCart().then(
      () => setError(null),
      (err) => setError(message(err, "Couldn't load your cart"))
    );
  }, []);
  const loadFirst = useRef(initialLines > 0);
  useEffect(() => {
    if (loadFirst.current) refresh();
  }, [refresh]);
  useEffect(() => onDataChanged(refresh), [refresh]);
  useEffect(() => () => window.clearTimeout(openTimer.current), []);

  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    pending.current += 1;
    const run = queue.current.then(job).finally(() => {
      pending.current -= 1;
      if (pending.current === 0) {
        cartSaves.pending = null;
        wanted.current.clear();
        newLines.current.clear();
        setOverrides(new Map());
        setAdded(new Map());
      }
    });
    queue.current = run.catch(() => {});
    cartSaves.pending = queue.current;
    return run;
  }, []);

  // The new quantity shows at once; the server's answer (or refusal) settles it.
  const change = useCallback(
    (variantId: number, quantity: number) => {
      const mine = Symbol();
      lastChange.current.set(variantId, mine);
      wanted.current.set(variantId, quantity);
      setOverrides(new Map(wanted.current));
      setError(null);
      enqueue(async () => {
        if (lastChange.current.get(variantId) !== mine) return; // a later click replaced this one
        await dealerApi.setItem(variantId, quantity);
      }).catch((err) => setError(message(err, "Couldn't update your cart")));
    },
    [enqueue]
  );

  // Like the website, everything the dealer sees happens on the click; the server is told afterwards.
  const add = useCallback<AddToDealerCart>(
    (product, variant, quantity) => {
      const flew = flyToCart(); // must run during the click, before anything is awaited
      const id = variant.variantId;
      const shown = wanted.current.get(id) ?? latest.current?.lines.find((l) => l.variantId === id)?.quantity ?? 0;
      const next = shown + (quantity ?? quickAddQuantity(variant, shown));
      wanted.current.set(id, next);
      newLines.current.set(id, previewLine(product, variant, next));
      setOverrides(new Map(wanted.current));
      setAdded(new Map(newLines.current));
      setError(null);
      activityId.current += 1;
      setActivity({ type: "item-added", productId: cartProductId(product.templateId, id), timestamp: Date.now(), id: activityId.current });
      // As on the website: let the flying image land before the drawer slides over the cart icon.
      if (window.matchMedia(CART_DRAWER_BREAKPOINT).matches) {
        openTimer.current = window.setTimeout(() => setOpenRaw(true), flew ? FLY_TO_CART_MS - 120 : 0);
      }
      return enqueue(async () => {
        // Added on top of what the server holds, in case a colleague changed this shared cart.
        const { quote: current } = await dealerApi.cart();
        const inCart = current.lines.find((l) => l.variantId === id)?.quantity ?? 0;
        const total = inCart + (quantity ?? quickAddQuantity(variant, inCart));
        await dealerApi.setItem(id, total);
        return total;
      }).catch((err) => {
        setError(message(err, "Couldn't add to cart"));
        throw err;
      });
    },
    [enqueue]
  );

  const lines = useMemo(() => {
    const saved = quote?.lines ?? [];
    const fromServer = saved.flatMap((l) => {
      const quantity = overrides.get(l.variantId) ?? l.quantity;
      return quantity > 0 ? [toCartLine(l, quantity)] : [];
    });
    const justAdded = [...added].flatMap(([id, line]) => {
      const quantity = overrides.get(id) ?? line.qty;
      return quantity > 0 && !saved.some((l) => l.variantId === id) ? [{ ...line, qty: quantity }] : [];
    });
    return [...fromServer, ...justAdded];
  }, [quote, overrides, added]);

  const openCartDrawer = useCallback(() => {
    setOpenRaw(true);
    refresh();
  }, [refresh]);
  const closeCartDrawer = useCallback(() => setOpenRaw(false), []);

  const view: CartView = {
    lines,
    cartCount: lines.reduce((n, l) => n + l.qty, 0),
    removeLine: (_productId, variantId) => change(Number(variantId), 0),
    setQuantity: (_productId, qty, variantId) => change(Number(variantId), qty),
    isCartDrawerOpen: openRaw && isDrawerBreakpoint,
    openCartDrawer,
    closeCartDrawer,
    recentCartActivity: activity,
  };

  const inclusive = quote?.lines.some((l) => l.taxBasis === "inclusive");

  return (
    <LanguageProvider fixed="en">
      <DealerCartContext.Provider value={add}>
        <CartViewContext.Provider value={view}>
          {children}
          <div className="print:hidden">
            <CartDrawer
              productPath={(p) => (p.odooId ? productPath({ name: p.name, templateId: p.odooId }) : "/catalog")}
              shopPath="/catalog"
              formatPrice={formatRupees}
              emptyDescription="Add products from your catalogue to place an order."
              summaryNote={quote ? `${inclusive ? "Prices include tax" : "Tax is added at checkout"}. Shipping: ${quote.shippingLabel}` : "Tax and shipping are confirmed at checkout"}
              loading={quote === undefined && !error}
              notice={error && <p role="alert" className="px-5 py-2.5 text-[12.5px] text-sale border-b border-line">{error}</p>}
              checkout={(_lines, closeDrawer) => {
                closeDrawer();
                // The same rule as the cart page: changed prices or problem lines are dealt with first.
                // While a save is on its way, the checkout page waits for it and applies the rule itself.
                navigate(cartSaves.pending || (quote && quote.canOrder && !quote.needsAcknowledgement) ? "/checkout" : "/cart");
              }}
            />
          </div>
        </CartViewContext.Provider>
      </DealerCartContext.Provider>
    </LanguageProvider>
  );
}
