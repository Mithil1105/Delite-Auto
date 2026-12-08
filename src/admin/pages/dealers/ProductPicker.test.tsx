// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PickerModal } from "./ProductPicker";

const mocks = vi.hoisted(() => {
  const variant = (id: number, value: string) => ({ odooVariantId: id, name: value, attributes: [{ attribute: "Colour", value }], price: 1, purchasable: true });
  const product = (id: number, name: string, variants: ReturnType<typeof variant>[], brand: string | null = null) => ({ odooTemplateId: id, name, primaryImage: `https://img.test/${id}.jpg`, purchasable: true, brand: brand ? { id: 1, name: brand } : null, variants });
  // 300 extra products on the second page, to cross the server's 200-per-request limit.
  const many = Array.from({ length: 300 }, (_, i) => product(1000 + i, `Bulk item ${i}`, [variant(1000 + i, "Std")]));
  return {
    pages: [[product(7, "Seat cover", [variant(1, "Black"), variant(2, "Red"), variant(3, "Blue")], "ALP"), product(8, "Socket set ( Wurth )", [variant(4, "Std")]), product(9, "Wrench", [variant(5, "Std")], "Wurth"), product(10, "9 INCH player", [variant(6, "Std")]), product(11, "GTO609C 6.5 inch speaker", [variant(7, "Std")])], many],
    assign: vi.fn(async (_dealer: string, ids: number[]) => ({ assigned: ids.length })),
  };
});

vi.mock("./adminDealerApi", () => ({
  adminDealers: {
    catalog: async () => ({ rows: [{ variantId: 3 }, { variantId: 6 }], total: 2, totalPages: 1, page: 1 }),
    assign: mocks.assign,
  },
}));
vi.mock("../../../services/catalog/supabaseCatalogService", () => ({
  fetchCatalogPage: async (n: number) => ({ items: mocks.pages[n - 1], page: n, pageSize: 60, total: 305, totalPages: 2 }),
  supabaseCatalogService: { getProductBySlug: async () => ({ media: [{ id: "a", type: "image", src: "https://img.test/a.jpg" }], description: "Soft fabric", categories: [], fitment: [] }) },
}));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let cleanup = () => {};
afterEach(() => {
  cleanup();
  mocks.assign.mockClear();
});

async function render() {
  const closed = vi.fn();
  const done = vi.fn();
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  await act(async () => root.render(<PickerModal dealerId="d" onClose={closed} onDone={done} />));
  await act(async () => {});
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  const click = (node: Element) => act(async () => void (node as HTMLElement).click());
  const set = (selector: string, value: string) =>
    act(async () => {
      const field = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
      field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    });
  const row = (name: string) => [...el.querySelectorAll("li")].find((li) => li.textContent!.includes(name))!;
  const ticked = (name: string) => [...row(name).querySelectorAll("input")].map((i) => i.checked);
  const names = () => [...el.querySelectorAll('li button[title="Preview product"]')].map((b) => b.textContent);
  const button = (text: string) => [...el.querySelectorAll("button")].find((b) => b.textContent!.trim().startsWith(text))!;
  const selectAll = () => [...el.querySelectorAll("label")].find((l) => l.textContent!.startsWith("Select all"))!;
  const dialogs = () => el.querySelectorAll('[role="dialog"]').length;
  return { el, closed, done, click, set, row, ticked, names, button, selectAll, dialogs };
}

describe("add products picker", () => {
  it("shows the product image and ticks from anywhere on the row, but not what the dealer has", async () => {
    const p = await render();
    expect(p.row("Seat cover").querySelector("img")!.getAttribute("src")).toBe("https://img.test/7.jpg");
    await p.click(p.row("Seat cover"));
    expect(p.ticked("Seat cover")).toEqual([true, true, false]);
    await p.click(p.row("Seat cover"));
    expect(p.ticked("Seat cover")).toEqual([false, false, false]);
    await p.click(p.row("Seat cover").querySelector("label span")!);
    expect(p.ticked("Seat cover")).toEqual([true, false, false]);
    expect(p.dialogs()).toBe(1);
  });

  it("searches without case or word order, and filters by company", async () => {
    const p = await render();
    await p.set("#pk-q", "SET socket");
    expect(p.names()).toEqual(["Socket set ( Wurth )"]);
    await p.set("#pk-q", "");
    await p.set("#pk-company", "Wurth");
    // The socket set has no brand in Odoo; its company comes from the title.
    expect(p.names()).toEqual(["Socket set ( Wurth )", "Wrench"]);
  });

  it("keeps the counts clear when the dealer's own products are hidden, and clears the search", async () => {
    const p = await render();
    const hide = [...p.el.querySelectorAll("label")].find((l) => l.textContent!.includes("Hide products"))!.querySelector("input")!;
    expect(p.el.textContent).toContain("305 found · 1 already added");
    expect(p.selectAll().textContent).toBe("Select all 304 products");
    await p.click(hide);
    expect(p.el.textContent).toContain("304 found · 1 already added (hidden)");
    expect(p.selectAll().textContent).toBe("Select all 304 products");
    // "9" is the 9 inch player, not the 9 inside GTO609C.
    await p.set("#pk-q", "9 inch");
    expect(p.names()).toEqual([]);
    expect(p.el.textContent).toContain("1 matching product is already added");
    await p.click(p.button("Show it"));
    expect(p.names()).toEqual(["9 INCH player"]);
    await p.click(p.el.querySelector('[aria-label="Clear search"]')!);
    expect((p.el.querySelector("#pk-q") as HTMLInputElement).value).toBe("");
    expect(p.el.querySelector('[aria-label="Clear search"]')).toBeNull();
  });

  it("selects every matching product and assigns them in batches", async () => {
    const p = await render();
    expect(p.selectAll().textContent).toBe("Select all 304 products");
    await p.click(p.selectAll().querySelector("input")!);
    expect(p.button("Assign").textContent).toContain("305");
    await p.click(p.button("Assign"));
    expect(mocks.assign.mock.calls.map((c) => c[1].length)).toEqual([200, 105]);
    expect(p.done).toHaveBeenCalledWith(305);
  });

  it("previews from the name without ticking, and Escape closes only the preview", async () => {
    const p = await render();
    await p.click([...p.row("Seat cover").querySelectorAll("button")].find((b) => b.textContent === "Seat cover")!);
    expect(p.dialogs()).toBe(2);
    expect(p.ticked("Seat cover")).toEqual([false, false, false]);
    expect(p.el.textContent).toContain("Soft fabric");
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(p.dialogs()).toBe(1);
    expect(p.closed).not.toHaveBeenCalled();
  });
});
