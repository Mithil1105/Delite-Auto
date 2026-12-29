// @vitest-environment jsdom
// Products page, and Delete / Restore in Product requests, with the server faked.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { api, auth } = vi.hoisted(() => ({ api: {} as Record<string, ReturnType<typeof vi.fn>>, auth: { adminRole: "owner" } }));
vi.mock("../dealers/adminDealerApi", () => ({ adminDealers: api }));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../../dealer/lib/realtime", () => ({ useAdminPendingOrdersRealtime: () => undefined }));

import { ProductRequests } from "../dealers/ProductRequests";
import RecycleBin from "../recycle-bin/RecycleBin";
import ProductBrowser from "./ProductBrowser";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mats = { templateId: 738, name: "Creta mats", sku: "CM-1", pricePaise: 1500000, imageUrl: null, vehicle: "car", brand: "4N", variants: 1, state: "live", slug: "creta-mats--738", dealerName: null, removalReason: null };
const entry = { id: 5, at: "2026-12-26T10:00:00Z", actorType: "admin", actorId: "a", actorName: "Jay", event: "product.approved", entity: "product_request", entityId: "r1", oldValue: null, newValue: { name: "Creta mats", number: "PRD-00001" }, dealerId: "d", dealerName: "Apex", product: null };
let root: Root;
let host: HTMLElement;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text);
const click = async (el: HTMLElement) => { await act(async () => el.click()); await settle(); };
const open = async (node: React.ReactNode, at = "/") => { await act(async () => root.render(<MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>)); await settle(); };

beforeEach(() => {
  auth.adminRole = "owner";
  for (const key of Object.keys(api)) delete api[key];
  Object.assign(api, {
    websiteProducts: vi.fn(async () => ({ rows: [mats], total: 1, page: 1, pageSize: 20 })),
    websiteProduct: vi.fn(async () => ({ product: mats })),
    websiteProductOpenOrders: vi.fn(async () => ({ count: 0 })),
    setWebsiteProductVisible: vi.fn(async (_id: number, visible: boolean) => ({ state: visible ? "live" : "hidden" })),
    archiveWebsiteProduct: vi.fn(async () => ({ state: "archived" })),
    unarchiveWebsiteProduct: vi.fn(async () => ({ state: "hidden" })),
    productRequests: vi.fn(async () => ({ rows: [], total: 0, page: 1, pageSize: 20 })),
    openProductCount: vi.fn(async () => ({ count: 0, removals: 0 })),
    list: vi.fn(async () => ({ rows: [] })),
    productHistory: vi.fn(async () => ({ rows: [entry], total: 1, page: 1, pageSize: 20 })),
    deleteProductHistory: vi.fn(async () => ({})),
    restoreProductHistory: vi.fn(async () => ({})),
    setProductBinDays: vi.fn(async (days: number) => ({ days })),
    productBin: vi.fn(async () => ({ rows: [{ ...entry, deletedAt: new Date().toISOString(), deletedBy: "Jay", goneAt: new Date(Date.now() + 30 * 86_400_000 - 1000).toISOString() }], total: 1, page: 1, pageSize: 20, days: 30 })),
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("Products page", () => {
  it("opens a product on a click, and hides, archives and unarchives it there", async () => {
    await open(<ProductBrowser />);
    expect(host.textContent).not.toMatch(/read-only|never writes/i);
    await click(host.querySelector("tbody tr")!);
    await click(button("Hide from website")!);
    expect(api.setWebsiteProductVisible).toHaveBeenCalledWith(738, false);
    expect(button("Show on website")).toBeTruthy();
    await click(button("Archive")!);
    expect(document.querySelector("#pz-note")).toBeNull(); // no dealer to tell
    await click([...document.querySelectorAll<HTMLButtonElement>('[aria-label="Archive product"] button')].find((b) => b.textContent?.trim() === "Archive")!);
    expect(api.archiveWebsiteProduct).toHaveBeenCalledWith(738, null);
    await click(button("Unarchive")!);
    expect(api.unarchiveWebsiteProduct).toHaveBeenCalledWith(738);
    expect(button("Show on website")).toBeTruthy();
  });

  it("opens the product in the address, and only shows it to merchandising", async () => {
    auth.adminRole = "merchandising";
    await open(<ProductBrowser />, "/?id=738");
    expect(api.websiteProduct).toHaveBeenCalledWith(738);
    expect(button("Open in Odoo")).toBeTruthy();
    expect(button("Hide from website")).toBeUndefined();
    expect(button("Archive")).toBeUndefined();
  });
});

describe("Product requests history", () => {
  it("says where a product is now after it was brought back, not \"Unarchived\"", async () => {
    api.productHistory.mockResolvedValue({ rows: [{ ...entry, event: "product.unarchived", newValue: { ...entry.newValue, published: true } }], total: 1, page: 1, pageSize: 20 });
    await open(<ProductRequests />, "/?view=history");
    expect(host.querySelector("ul")!.textContent).toContain("On website");
    expect(host.querySelector("ul")!.textContent).not.toContain("Unarchived");
  });

  it("deletes with one click, and has no activity, timeline or bin tab", async () => {
    await open(<ProductRequests />, "/?view=history");
    expect([...host.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(["Requests", "History"]);
    await click(button("View")!);
    expect(document.body.textContent).not.toContain("Timeline");
    await click(document.querySelector<HTMLElement>('[aria-label="Close"]')!);
    await click(button("Delete")!);
    expect(api.deleteProductHistory).toHaveBeenCalledWith("r1");
    const message = host.querySelector('[role="status"]')!;
    expect(message.textContent).toContain("Creta mats was deleted from History.");
    expect(message.className).toContain("text-sale"); // red, not the green of an approval
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Open recycle bin")?.getAttribute("href")).toBe("/admin/recycle-bin");
  });

  it("restores from the Recycle bin page, which says when each item is removed and saves the days", async () => {
    await open(<RecycleBin />);
    expect(host.textContent).toMatch(/Removed for good on.*30 days left/);
    expect(host.querySelector("li")!.textContent).toContain("Deleted");
    expect(host.querySelector("li")!.textContent).not.toMatch(/Approved|Unarchived/);
    expect(button("Save")!.disabled).toBe(true);
    const days = host.querySelector<HTMLInputElement>("#bin-days")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(days, "7");
      days.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("Save")!);
    expect(api.setProductBinDays).toHaveBeenCalledWith(7);
    expect(host.textContent).toContain("Saved. Items are removed 7 days after you delete them.");
    await click(button("Restore")!);
    expect(api.restoreProductHistory).toHaveBeenCalledWith("r1");
    expect(host.textContent).toContain("Creta mats is back in History.");
  });
});
