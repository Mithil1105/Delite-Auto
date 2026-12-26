// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ProductRequest } from "../lib/productRequests";

const base = { id: "1", number: "PRD-00001", status: "approved", name: "Live mats", description: "Mats", sku: null, barcode: null, vehicle: "car", brandId: null, brandName: null, typeId: null, typeName: null, fits: null, dealerPricePaise: 100, gstRate: 18, hsnCode: null, quantity: 1, weightGrams: null, photos: [], note: null, published: true, removalReason: null, odooState: "live", liveSlug: "live-mats--901", createdAt: "2026-12-26T09:00:00Z", updatedAt: "2026-12-26T09:00:00Z" } satisfies ProductRequest;
vi.mock("../lib/dealerApi", () => ({
  dealerApi: {
    productRequests: async () => ({ requests: [base, { ...base, id: "2", number: "PRD-00002", name: "Waiting mats", status: "pending", published: false, odooState: null, liveSlug: null }] }),
    productOptions: async () => ({ brands: [], types: [] }),
  },
}));

const { MyProducts } = await import("./MyProducts");
let host: HTMLDivElement;
let root: Root;
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<MyProducts />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it("opens a live product on the website and keeps the preview window for the others", () => {
  const links = [...host.querySelectorAll("a")];
  expect(links.map((a) => a.getAttribute("href"))).toEqual(["/product/live-mats--901?yours=1"]);
  expect(button("Preview")).toBeTruthy();
});

it("goes back from the form to the list", async () => {
  await act(async () => button("Add product")!.click());
  expect(host.textContent).not.toContain("Live mats");
  await act(async () => button("Back to My Products")!.click());
  expect(host.querySelector("form")).toBeNull();
  expect(host.textContent).toContain("Live mats");
});
