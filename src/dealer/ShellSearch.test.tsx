// @vitest-environment jsdom
// The top bar's search answers from the list held in the browser, and asks the server only when there is none.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ searchIndex: vi.fn(), catalog: vi.fn() }));
const brandRef = vi.hoisted(() => ({ mark: undefined as string | undefined }));
const auth = vi.hoisted(() => ({ ready: true, signedIn: true, signOut: () => undefined, email: "a@b.test", mustChangePassword: false }));
vi.mock("./DealerAuth", () => ({ useDealerAuth: () => auth }));
vi.mock("./lib/dealerApi", async (orig) => ({
  ...(await orig<typeof import("./lib/dealerApi")>()),
  dealerApi: {
    meEssential: async () => ({ dealer: { id: "d1", displayName: "Acme" }, user: { name: "Asha", orderSoundsEnabled: true }, branding: brandRef.mark ? { logoPath: null, coverPath: null, accentColor: "#10148F", tagline: null, welcomeText: null, deliteMark: brandRef.mark } : null, terms: null, support: null, cartLines: 0 }),
    searchIndex: () => api.searchIndex(),
    catalog: () => api.catalog(),
    meExtra: async () => ({ credit: null, offers: [], stats: { assignedProducts: 0, orderableProducts: 0, totalOrders: 0, openOrders: 0 }, recentOrders: [], featured: [] }),
  },
}));
vi.mock("./lib/realtime", () => ({ useDealerPortalRealtime: () => undefined, useDealerOrderRealtime: () => ({ reconnecting: false }) }));
vi.mock("./NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("../components/cart/CartButton", () => ({ CartButton: () => null }));
vi.mock("./cart/DealerCartProvider", () => ({ DealerCartProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import { DealerShell } from "./DealerShell";
import { dataChanged } from "./lib/transport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => { brandRef.mark = undefined; document.body.innerHTML = ""; });

const mount = async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><DealerShell /></MemoryRouter>));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  return { host, root };
};
const type = async (host: HTMLElement, text: string) => {
  const input = host.querySelector<HTMLInputElement>("input[type=search]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const product = (templateId: number, name: string, fromPricePaise: number) => ({ templateId, name, skus: [`SK-${templateId}`], imageUrl: null, category: "Mats", fromPricePaise, taxBasis: "exclusive", variantCount: 1 });

describe("dealer top bar search", () => {
  it("shows the dealer's own products and prices at once, and gets a new list when Delite changes something", async () => {
    api.searchIndex.mockResolvedValue({ items: [product(1, "Floor Mat", 380000), product(2, "Horn", 90000)] });
    const { host, root } = await mount();
    await type(host, "mat");
    const shown = () => [...host.querySelectorAll("[role=option]")].map((o) => o.textContent);
    expect(shown()[0]).toContain("Floor MatSKU SK-1");
    expect(shown()[0]).toContain("3,800");
    expect(api.catalog).not.toHaveBeenCalled();
    expect(api.searchIndex).toHaveBeenCalledTimes(1);

    api.searchIndex.mockResolvedValue({ items: [product(1, "Floor Mat", 350000)] });
    await act(async () => dataChanged());
    await type(host, "floor");
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(shown()[0]).toContain("3,500");
    await act(async () => root.unmount());
  });

  it("falls back to the server when the list can't be loaded", async () => {
    dataChanged();
    api.searchIndex.mockRejectedValue(new Error("down"));
    api.catalog.mockResolvedValue({ total: 1, items: [{ ...product(3, "Seat Cover", 50000), sku: "S", categories: [], variants: [{ pricePaise: 50000, taxBasis: "exclusive" }] }] });
    const { host, root } = await mount();
    await type(host, "seat");
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(host.querySelector("[role=option]")!.textContent).toContain("Seat Cover");
    await act(async () => root.unmount());
  });
});
