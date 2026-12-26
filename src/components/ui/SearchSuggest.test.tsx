// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchSuggest, type SuggestResult } from "./SearchSuggest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let path = "";
const load = vi.fn<(q: string) => Promise<SuggestResult>>();
const instant = vi.fn<(q: string) => SuggestResult | null>();
const onSubmit = vi.fn();
const Where = () => { path = useLocation().pathname; return null; };
function Box() {
  const [value, setValue] = useState("");
  return <SearchSuggest value={value} onChange={setValue} onSubmit={onSubmit} instant={instant} load={load} placeholder="Search" inputClassName="" labels={{ input: "Search products", loading: "Searching", none: (q) => `Nothing for ${q}`, failed: "Search failed", seeAll: (n) => `See all ${n}` }} />;
}
const input = () => document.querySelector("input")!;
const type = async (text: string, wait = 300) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), text);
  input().dispatchEvent(new Event("input", { bubbles: true }));
  await vi.advanceTimersByTimeAsync(wait);
});
const key = async (k: string) => act(async () => { input().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); });
const enter = async () => act(async () => { document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
const item = (n: number, name: string) => ({ id: n, to: `/product/${n}`, name, imageUrl: null, price: "₹100" });

beforeEach(async () => {
  vi.useFakeTimers();
  document.body.innerHTML = "";
  load.mockReset().mockImplementation(async (q) => ({ items: [item(1, `${q} one`), item(2, `${q} two`)], total: 30 }));
  instant.mockReset().mockReturnValue(null);
  onSubmit.mockReset();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<MemoryRouter><Box /><Where /></MemoryRouter>));
});
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

describe("search suggestions", () => {
  it("shows matching products from the first letter, with one request per pause", async () => {
    await type("m", 100);
    await type("ma", 100);
    await type("mat");
    expect(load.mock.calls).toEqual([["mat"]]);
    expect([...document.querySelectorAll("[role=option]")].map((o) => o.textContent)).toEqual(["Mmat one₹100", "Mmat two₹100"]);
    expect(document.body.textContent).toContain("See all 30");
  });

  it("opens a product by click, or by arrow and Enter; plain Enter shows all results", async () => {
    await type("mat");
    await act(async () => document.querySelectorAll<HTMLAnchorElement>("[role=option] a")[1].click());
    expect(path).toBe("/product/2");
    expect(document.querySelector("[role=listbox]")).toBeNull();

    await type("seat");
    await key("ArrowDown");
    await enter();
    expect(path).toBe("/product/1");
    expect(onSubmit).not.toHaveBeenCalled();

    await type("horn");
    await enter();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("answers at once, with no request, when the list is already in the browser", async () => {
    instant.mockImplementation((q) => ({ items: [item(1, `${q} here`)], total: 1 }));
    await type("m", 0);
    expect(document.querySelector("[role=option]")!.textContent).toContain("m here");
    await type("ma", 0);
    expect(document.querySelector("[role=option]")!.textContent).toContain("ma here");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(load).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("Searching");
  });

  it("ignores a slow answer to an older word", async () => {
    let slow!: (r: SuggestResult) => void;
    load.mockImplementationOnce(() => new Promise((r) => { slow = r; }));
    await type("old");
    await type("new");
    await act(async () => slow({ items: [item(9, "old result")], total: 1 }));
    expect(document.body.textContent).toContain("new one");
    expect(document.body.textContent).not.toContain("old result");
  });

  it("says when nothing matches or search fails, and closes on Escape or when cleared", async () => {
    load.mockResolvedValueOnce({ items: [], total: 0 });
    await type("zzz");
    expect(document.body.textContent).toContain("Nothing for zzz");
    load.mockRejectedValueOnce(new Error("down"));
    await type("mat");
    expect(document.body.textContent).toContain("Search failed");
    await type("seat");
    await key("Escape");
    expect(document.querySelector("[role=listbox]")).toBeNull();
    await type("seat 2");
    expect(document.querySelector("[role=listbox]")).not.toBeNull();
    await type("");
    expect(document.querySelector("[role=listbox]")).toBeNull();
  });
});
