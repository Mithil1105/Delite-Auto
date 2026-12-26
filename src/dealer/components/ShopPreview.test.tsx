// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Category, Product } from "../../data/types";
import { LanguageProvider } from "../../i18n/LanguageContext";
import type { PagedProductQuery } from "../../services/catalog/types";
import { catalogService } from "../../services/catalog/catalogService";
import { ListingPreview, type ListingPreviewData } from "./ListingPreview";

const product = (n: number, name: string, price = 1000, purchasable = true) => ({ id: String(n), slug: `p${n}`, name, price, categories: [], purchasable, variantCount: 1 }) as unknown as Product;
const shop = { items: [] as Product[], fail: false, asked: [] as PagedProductQuery[] };
vi.mock("../../lib/reviews/reviewStats", () => ({ useReviewStat: () => undefined }));
let root: Root;
const data: ListingPreviewData = { name: "My mats", description: "Good mats for the car", fits: null, vehicle: "car", brand: "4N", type: "CAR MATS", typeId: 59, photos: [] };
const onClose = () => {};
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
/** Until nothing is loading any more; fails if it never stops. */
const settle = async () => {
  await tick();
  for (let i = 0; document.body.textContent!.includes("Loading"); i++) {
    if (i > 300) throw new Error("still loading");
    await tick();
  }
  await tick();
};
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(text) || b.getAttribute("aria-label") === text)!;
const click = async (el: HTMLElement) => { act(() => el.click()); await settle(); };
const pick = async (id: string, text: string) => { await click(document.getElementById(id)!); await click([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent!.includes(text))!); };
const names = () => [...document.querySelectorAll(".line-clamp-2")].map((e) => e.textContent);
const openShop = async (d = data) => {
  act(() => root.render(<LanguageProvider fixed="en"><ListingPreview data={d} onClose={onClose} /></LanguageProvider>));
  await settle();
  await click(button("In the shop"));
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Object.assign(shop, { items: [product(1, "Alpha", 400), product(2, "My mats"), product(3, "Beta", 1500), product(4, "Zeta", 3000, false), product(5, "Omega", 800), product(6, "Kappa", 900)], fail: false, asked: [] });
  // Replaced on the object itself: vi.mock misses one of two dynamic imports made at the same moment, and would then ask the live store.
  vi.spyOn(catalogService, "getCategories").mockResolvedValue([{ odooId: 59, name: "CAR MATS", role: "other" }, { odooId: 25, name: "4N", role: "brand" }, { odooId: 26, name: "SONY", role: "brand" }] as unknown as Category[]);
  vi.spyOn(catalogService, "getProductsPage").mockImplementation(async (q) => {
    shop.asked.push(q);
    if (shop.fail) throw new Error("down");
    return { items: shop.items.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: shop.items.length, page: q.page, pageSize: q.pageSize, totalPages: 1 };
  });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("shop preview", () => {
  it("puts the dealer's product between real ones, never twice, with four on a page", async () => {
    await openShop();
    expect(shop.asked[0]).toMatchObject({ categoryId: 59 });
    expect(names()).toEqual(["Alpha", "My mats", "Beta", "Zeta"]);
    await click(button("Next"));
    expect(names()).toEqual(["Omega", "Kappa"]);
    await click(button("Show my product"));
    expect(names()).toContain("My mats");
  });

  it("filters by price and stock, and hides the dealer's product when it does not match", async () => {
    await openShop();
    await click(button("Filter"));
    await pick("sp-price", "Under");
    expect(names()).toEqual(["Alpha", "My mats"]);
    await click(button("Clear filters"));
    await pick("sp-stock", "Out of Stock");
    expect(names()).toEqual(["Zeta"]);
    await click(button("Clear filters"));
    await pick("sp-brand", "SONY");
    expect(shop.asked.at(-1)).toMatchObject({ brandCategoryId: 26 });
    expect(names()).not.toContain("My mats");
    expect(document.body.textContent).toContain("does not match these filters");
  });

  it("asks the server to sort, and places the dealer's product by name", async () => {
    shop.items = [product(1, "Alpha"), product(2, "Beta"), product(3, "Zeta")];
    await openShop();
    await pick("sp-sort", "Name");
    expect(shop.asked.at(-1)).toMatchObject({ sort: "name" });
    expect(names()).toEqual(["Alpha", "Beta", "My mats", "Zeta"]);
  });

  it("opens on all car products when the type is nearly empty", async () => {
    shop.items = [product(1, "Alpha")];
    await openShop();
    expect(shop.asked.at(-1)).toMatchObject({ vehicle: "car", categoryId: undefined });
  });

  it("still shows the dealer's product when the shop can't be reached, and can try again", async () => {
    shop.fail = true;
    await openShop();
    expect(names()).toEqual(["My mats"]);
    shop.fail = false;
    await click(button("Try again"));
    expect(names()).toContain("Alpha");
  });
});

it("quantity, cart, wishlist and breadcrumb work on the product page", async () => {
  act(() => root.render(<LanguageProvider fixed="en"><ListingPreview data={data} onClose={onClose} /></LanguageProvider>));
  await settle();
  await click(button("More"));
  await click(button("Add to Cart"));
  expect(document.querySelector('[role="status"]')!.textContent).toContain("2 in the cart");
  await click(button("Save to wishlist"));
  expect(button("Save to wishlist").getAttribute("aria-pressed")).toBe("true");
  await click(button("All products"));
  expect(shop.asked.at(-1)).toMatchObject({ vehicle: undefined, categoryId: undefined });
  expect(names()).toContain("My mats");
});
