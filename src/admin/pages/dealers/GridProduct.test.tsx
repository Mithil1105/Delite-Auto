// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import DealerCatalog from "./DealerCatalog";

const row = { variantId: 317, templateId: 7, sku: null, name: "Seat cover", isVisible: true, isOrderable: true, minQty: 1, qtyMultiple: 1, featuredRank: null, activePrice: null, draftPrice: null, tiers: [], state: "missing_price", publicPricePaise: 1999000, availableInOdoo: true };

vi.mock("./adminDealerApi", () => ({ adminDealers: { catalog: async () => ({ rows: [row], page: 1, total: 1, totalPages: 1 }) } }));
vi.mock("./DealerDetail", () => ({ useDealerDetail: () => ({ detail: { dealer: { id: "d", contact_email: "a@a.test", display_name: "A" }, stats: { draftPrices: 0 } }, reload: () => {} }) }));
vi.mock("../../../services/catalog/supabaseCatalogService", () => ({
  supabaseCatalogService: {
    getProductsPage: async () => ({ items: [{ odooId: 7, primaryImage: "https://img.test/7.jpg" }] }),
    getProductBySlug: async () => ({ media: [], description: "Soft fabric", categories: [], fitment: [] }),
  },
}));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let cleanup = () => {};
afterEach(() => cleanup());

describe("price table products", () => {
  it("shows the product image and opens its details from the name", async () => {
    const el = document.body.appendChild(document.createElement("div"));
    const root = createRoot(el);
    await act(async () => root.render(<DealerCatalog />));
    cleanup = () => {
      act(() => root.unmount());
      el.remove();
    };
    expect(el.querySelector("td img")!.getAttribute("src")).toBe("https://img.test/7.jpg");
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent === "Seat cover")!.click());
    const dialog = el.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Soft fabric");
    expect(dialog.textContent).toContain("Open in Odoo");
  });
});
