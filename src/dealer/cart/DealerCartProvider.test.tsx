// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartButton } from "../../components/cart/CartButton";
import type { CatalogProduct, Quote } from "../lib/dealerApi";
import { ProductCard } from "../pages/Catalog";
import { quickAddQuantity } from "./cartActions";
import { DealerCartProvider } from "./DealerCartProvider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const server = vi.hoisted(() => ({ quantity: 0, writes: [] as number[], refuse: false, hold: null as Promise<void> | null }));

function quote(): Quote {
  const lines = server.quantity
    ? [{ variantId: 11, templateId: 7, sku: "MAT-1", name: "Floor mat", quantity: server.quantity, unitPricePaise: 12550, taxBasis: "exclusive" as const, subtotalPaise: server.quantity * 12550, taxPaise: 0, totalPaise: server.quantity * 12550, minQty: 3, qtyMultiple: 1, previousPricePaise: null, priceChanged: false, tierMinQty: 1, issues: [], imageUrl: null, attributes: [] }]
    : [];
  return { fingerprint: "f", expiresAt: "", lines, subtotalPaise: 0, taxPaise: 0, shippingPaise: 0, shippingLabel: "To be confirmed", totalPaise: 0, canOrder: lines.length > 0, needsAcknowledgement: false, purchaseMethod: "request_order", paymentTerms: null, credit: null };
}

vi.mock("../lib/transport", async (original) => ({
  ...(await original<typeof import("../lib/transport")>()),
  callApi: vi.fn(async (_fn: string, action: string, payload?: { quantity: number }) => {
    await server.hold;
    if (action === "cart.setItem") {
      const { ApiError } = await import("../lib/transport");
      if (server.refuse) throw new ApiError("VALIDATION", "This product is out of stock");
      server.quantity = payload!.quantity;
      server.writes.push(payload!.quantity);
    }
    return { quote: quote() };
  }),
}));

const product: CatalogProduct = {
  templateId: 7, name: "Floor mat", sku: "MAT-1", imageUrl: null, media: [], categories: ["Mats"], description: null, fromPricePaise: 12550,
  variants: [{ variantId: 11, name: "Floor mat", sku: "MAT-1", attributes: [], pricePaise: 12550, publicPricePaise: null, taxBasis: "exclusive", tiers: [], minQty: 3, qtyMultiple: 1, orderable: true, unavailableReason: null }],
} as CatalogProduct;

let host: HTMLDivElement;
let root: Root;
let path = "";
const Where = () => {
  path = useLocation().pathname;
  return null;
};
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  await act(async () => void (el as HTMLElement).click());
  await settle();
};
const drawer = () => host.querySelector('[role="dialog"]')!;
const byText = (scope: Element, text: string) => [...scope.querySelectorAll("button, a")].find((e) => e.textContent?.trim() === text);

beforeEach(async () => {
  Object.assign(server, { quantity: 0, writes: [], refuse: false, hold: null });
  window.matchMedia = ((query: string) => ({ matches: query.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView = () => {};
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/catalog"]}>
        <DealerCartProvider initialLines={0} onLineCount={() => {}}>
          <CartButton label={(n) => `Cart ${n}`} className="" badgeClassName="badge" />
          <ProductCard product={product} />
          <Where />
        </DealerCartProvider>
      </MemoryRouter>
    )
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("dealer cart on the website's cart components", () => {
  it("adds the minimum from a card, opens the drawer and keeps the badge in step", async () => {
    expect(drawer().getAttribute("aria-hidden")).toBe("true");
    await click(byText(host, "Add to Cart"));
    expect(server.writes).toEqual([3]);
    expect(drawer().getAttribute("aria-hidden")).toBe("false");
    expect(drawer().textContent).toContain("Your Cart");
    expect(drawer().textContent).toContain("Floor mat");
    expect(drawer().textContent).toContain("SKU MAT-1");
    expect(drawer().textContent).toContain("₹376.50");
    expect(host.querySelector(".badge")?.textContent).toBe("3");
    expect(drawer().querySelector<HTMLButtonElement>('[aria-label="Decrease quantity"]')!.disabled).toBe(true);
  });

  it("shows the item on the click, before the server has answered", async () => {
    let answer = () => {};
    server.hold = new Promise<void>((resolve) => (answer = resolve));
    await click(byText(host, "Add to Cart"));
    expect(server.writes).toEqual([]);
    expect(drawer().getAttribute("aria-hidden")).toBe("false");
    expect(drawer().textContent).toContain("Floor mat");
    expect(drawer().textContent).toContain("₹376.50");
    expect(host.querySelector(".badge")?.textContent).toBe("3");
    expect(host.textContent).toContain("Added to Cart");
    await act(async () => answer());
    await settle();
    expect(server.writes).toEqual([3]);
    expect(host.querySelector(".badge")?.textContent).toBe("3");
  });

  it("keeps every click made while the server is still saving", async () => {
    let answer = () => {};
    server.hold = new Promise<void>((resolve) => (answer = resolve));
    await click(byText(host, "Add to Cart"));
    await click(drawer().querySelector('[aria-label="Increase quantity"]'));
    await click(byText(host, "Added to Cart"));
    expect(host.querySelector(".badge")?.textContent).toBe("5");
    await act(async () => answer());
    await settle();
    expect(server.quantity).toBe(5);
    expect(host.querySelector(".badge")?.textContent).toBe("5");
  });

  it("changes and removes quantities from the drawer", async () => {
    await click(byText(host, "Add to Cart"));
    await click(drawer().querySelector('[aria-label="Increase quantity"]'));
    expect(server.quantity).toBe(4);
    expect(host.querySelector(".badge")?.textContent).toBe("4");
    await click(byText(drawer(), "Remove"));
    expect(server.quantity).toBe(0);
    expect(drawer().textContent).toContain("Your cart is empty");
    expect(host.querySelector(".badge")).toBeNull();
  });

  it("takes the item back and says why when the server refuses", async () => {
    server.refuse = true;
    await click(byText(host, "Add to Cart"));
    expect(drawer().textContent).toContain("This product is out of stock");
    expect(drawer().textContent).toContain("Your cart is empty");
    expect(host.querySelector(".badge")).toBeNull();
    expect(host.querySelector('[data-product-card] [role="alert"]')?.textContent).toBe("This product is out of stock");
  });

  it("checks out on the portal's own page, never the website's", async () => {
    await click(byText(host, "Add to Cart"));
    await click(byText(drawer(), "Checkout"));
    expect(path).toBe("/checkout");
  });

  it("adds a step at a time once the minimum is met", () => {
    expect(quickAddQuantity({ minQty: 3, qtyMultiple: 1 }, 0)).toBe(3);
    expect(quickAddQuantity({ minQty: 3, qtyMultiple: 1 }, 3)).toBe(1);
    expect(quickAddQuantity({ minQty: 5, qtyMultiple: 4 }, 0)).toBe(8);
    expect(quickAddQuantity({ minQty: 10, qtyMultiple: 1 }, 2)).toBe(8);
  });
});
