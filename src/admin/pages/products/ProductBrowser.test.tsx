// @vitest-environment jsdom
// Products page, and Delete / Restore in Product requests, with the server faked.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { api, auth } = vi.hoisted(() => ({ api: {} as Record<string, ReturnType<typeof vi.fn>>, auth: { adminRole: "owner" } }));
vi.mock("../../../services/cms/publishSignal", async (original) => ({ ...(await original<object>()), announcePublish: vi.fn() }));
vi.mock("../dealers/adminDealerApi", () => ({ adminDealers: api }));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../../dealer/lib/realtime", () => ({ useAdminPendingOrdersRealtime: () => undefined }));

const bin = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../../../lib/supabaseClient", () => ({ supabase: { rpc: bin.rpc, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) } }, isSupabaseConfigured: true }));

import { useBinDelete } from "../../components/BinDelete";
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
  bin.rpc.mockReset().mockResolvedValue({ data: { rows: [], total: 0, days: 30, counts: {} }, error: null });
  auth.adminRole = "owner";
  for (const key of Object.keys(api)) delete api[key];
  Object.assign(api, {
    websiteProducts: vi.fn(async () => ({ rows: [mats], total: 1, page: 1, pageSize: 20 })),
    allWebsiteProducts: vi.fn(async () => ({ rows: [mats, { ...mats, templateId: 9, name: "Seat cover", sku: null, variantSkus: "SC-RED SC-BLUE", state: "hidden" }, { ...mats, templateId: 10, name: "Old horn", state: "archived" }] })),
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

  it("filters and searches without asking the server once the whole list is there", async () => {
    await open(<ProductBrowser />);
    const names = () => [...host.querySelectorAll("tbody tr")].map((r) => r.querySelector("span.font-medium")!.textContent);
    expect(names()).toEqual(["Creta mats", "Seat cover"]);
    api.websiteProducts.mockClear();
    const choose = async (label: string) => {
      await act(async () => host.querySelector<HTMLButtonElement>("#pb-state")!.click());
      await act(async () => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent === label)!.click()); // no waiting
    };
    await choose("Hidden");
    expect(names()).toEqual(["Seat cover"]);
    await choose("Archived");
    expect(names()).toEqual(["Old horn"]);
    await choose("All except archived");
    const box = host.querySelector<HTMLInputElement>('[aria-label="Search products"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "sc-blue");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(names()).toEqual(["Seat cover"]);
    expect(api.websiteProducts).not.toHaveBeenCalled();
  });

  it("goes back a page when the last product of the last page leaves the list", async () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ ...mats, templateId: 100 + i, name: `P${i}` }));
    api.allWebsiteProducts.mockResolvedValue({ rows: many });
    await open(<ProductBrowser />);
    await click([...host.querySelectorAll("button")].find((b) => b.textContent === "Next")!);
    expect(host.querySelectorAll("tbody tr")).toHaveLength(1);
    api.allWebsiteProducts.mockResolvedValue({ rows: many.slice(0, 20) });
    await act(async () => { const { dataChanged } = await import("../../../dealer/lib/transport"); dataChanged(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(host.querySelectorAll("tbody tr")).toHaveLength(20);
  });

  it("asks the server for each filter when there are too many products to hold", async () => {
    api.allWebsiteProducts.mockResolvedValue({ rows: null });
    await open(<ProductBrowser />);
    await act(async () => host.querySelector<HTMLButtonElement>("#pb-state")!.click());
    await click([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent === "Hidden")!);
    expect(api.websiteProducts).toHaveBeenLastCalledWith({ state: "hidden", search: undefined, page: 1 });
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
    expect(message.textContent).toContain("Creta mats deleted. It is in the Recycle bin.");
    expect(message.className).toContain("text-sale"); // red, not the green of an approval
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Open Recycle bin")?.getAttribute("href")).toBe("/admin/recycle-bin");
  });

  it("restores from the Recycle bin page, which says when each item is removed and saves the days", async () => {
    await open(<RecycleBin />);
    expect(host.textContent).toMatch(/Removed on.*30 days left/);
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
    expect(host.textContent).toContain("Saved. Items are removed 7 days after you delete them");
    await click(button("Restore")!);
    expect(api.restoreProductHistory).toHaveBeenCalledWith("r1");
    expect(host.textContent).toContain("Creta mats is back in History");
  });
});

describe("Delete for orders and payments", () => {
  const reload = vi.fn();
  function List() {
    const list = useBinDelete("dealer_order", reload);
    return <div>{list.notice}{list.button("o1", "SO-1")}</div>;
  }

  it("sends the order to the recycle bin and says so in red", async () => {
    await open(<List />);
    await click(button("Delete")!);
    expect(bin.rpc).toHaveBeenCalledWith("admin_bin_delete", { p_kind: "dealer_order", p_id: "o1" });
    expect(reload).toHaveBeenCalled();
    const notice = host.querySelector('[role="status"]')!;
    expect(notice.textContent).toContain("SO-1 deleted. It is in the Recycle bin");
    expect(notice.className).toContain("text-sale");
    expect(host.querySelector("a")!.getAttribute("href")).toBe("/admin/recycle-bin?section=dealer_order");
  });

  it("shows why an order can't be deleted, but not technical errors", async () => {
    await open(<List />);
    bin.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Accept or reject this order first" } });
    await click(button("Delete")!);
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("Accept or reject this order first");
    bin.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "relation missing" } });
    await click(button("Delete")!);
    expect(host.textContent).not.toContain("relation missing");
  });

  it("is only there for an owner or admin", async () => {
    auth.adminRole = "support";
    await open(<List />);
    expect(button("Delete")).toBeUndefined();
  });

  it("has a section per kind in the Recycle bin and restores from it", async () => {
    const item = { id: "p1", title: "S00012", customer: "Asha", amount: 1500, method: "razorpay", status: "paid", createdAt: "2026-12-20T10:00:00Z", deletedAt: new Date().toISOString(), deletedBy: "Jay", goneAt: new Date(Date.now() + 5 * 86_400_000 - 1000).toISOString() };
    bin.rpc.mockImplementation(async (fn: string, args: { p_kind: string }) => ({ data: fn === "admin_bin_list" ? { rows: args.p_kind === "payment" ? [item] : [], total: args.p_kind === "payment" ? 1 : 0, days: 30, counts: { payment: 1 } } : null, error: null }));
    await open(<RecycleBin />);
    expect([...host.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(["Products1", "Services", "Service enquiries", "Orders", "Payments1", "Dealer orders"]);
    await click([...host.querySelectorAll<HTMLElement>('[role="tab"]')][4]);
    expect(host.querySelector("li")!.textContent).toMatch(/Payment of .*S00012 · Asha · Online · paid.*5 days left/);
    await click(button("Restore")!);
    expect(bin.rpc).toHaveBeenCalledWith("admin_bin_restore", { p_kind: "payment", p_id: "p1" });
    expect(host.textContent).toContain("is back in Payments");
  });

  it("shows a deleted service with its enquiries, and restores it", async () => {
    const base = { method: null, status: null, createdAt: "2026-12-20T10:00:00Z", deletedAt: new Date().toISOString(), deletedBy: "Jay", goneAt: new Date(Date.now() + 86_400_000 - 1000).toISOString() };
    const rows: Record<string, unknown[]> = {
      service: [{ ...base, id: "s1", title: "PPF", customer: null, amount: null, priceFrom: false, image: null, enquiries: 1 }],
      service_enquiry: [{ ...base, id: "e1", title: "Asha", customer: "+919876543210", amount: null, status: "new", service: "PPF", choice: "SUV" }],
    };
    bin.rpc.mockImplementation(async (fn: string, args: { p_kind: string }) => ({ data: fn === "admin_bin_list" ? { rows: rows[args.p_kind] ?? [], total: rows[args.p_kind]?.length ?? 0, days: 1, counts: { service: 1, service_enquiry: 1 } } : null, error: null }));
    await open(<RecycleBin />);
    const tab = (i: number) => click([...host.querySelectorAll<HTMLElement>('[role="tab"]')][i]);
    await tab(2);
    expect(host.querySelector("li")!.textContent).toMatch(/AshaPPF · SUV · \+919876543210 · .*1 day left/);
    await tab(1);
    expect(host.querySelector("li")!.textContent).toMatch(/PPFPrice on enquiry · 1 enquiry.*1 day left/);
    await click(button("Restore")!);
    expect(bin.rpc).toHaveBeenCalledWith("admin_bin_restore", { p_kind: "service", p_id: "s1" });
    expect(host.textContent).toContain("PPF is back in Services");
  });
});
