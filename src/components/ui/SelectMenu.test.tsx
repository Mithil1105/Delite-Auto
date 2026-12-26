// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logoSources } from "../../dealer/lib/productSelectOptions";
import { showFieldProblem } from "../../lib/fieldProblem";
import { SelectMenu, type SelectOption } from "./SelectMenu";

let root: Root;
let host: HTMLElement;
const brands: SelectOption[] = [{ value: "", label: "No brand" }, ...["4N", "ALP", "GALIO", "GODREJ", "JBL", "JVC", "QUBO", "SONY"].map((n) => ({ value: n, label: n, logos: [] })), { value: "other", label: "Other brand", always: true }];

const mount = (options: SelectOption[], start = "") => {
  const Demo = () => {
    const [value, setValue] = useState(start);
    return <SelectMenu id="s" label="Brand" value={value} options={options} onChange={setValue} />;
  };
  act(() => root.render(<Demo />));
};
const button = () => document.getElementById("s") as HTMLButtonElement;
const rows = () => [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent);
const press = (key: string) => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
const search = (text: string) =>
  act(() => {
    const el = document.querySelector<HTMLInputElement>('[role="combobox"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("SelectMenu", () => {
  it("searches a long list, always keeps 'Other brand', and picks with Enter", () => {
    mount(brands);
    act(() => button().click());
    search("so");
    expect(rows()).toEqual(["SSONY", "OOther brand"].map((x) => x.replace(/^OO/, "O")));
    press("Enter");
    expect(button().getAttribute("aria-label")).toBe("Brand: SONY");
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it("has no search box on a short list and works with the arrow keys", () => {
    mount(brands.slice(0, 4));
    act(() => button().click());
    expect(document.querySelector('[role="combobox"]')).toBeNull();
    press("ArrowDown");
    press("ArrowDown");
    press("Enter");
    expect(button().getAttribute("aria-label")).toBe("Brand: ALP");
  });

  it("Esc closes the list without choosing and without reaching the window around it", () => {
    mount(brands, "JBL");
    const outer = vi.fn();
    window.addEventListener("keydown", outer);
    act(() => button().click());
    press("Escape");
    window.removeEventListener("keydown", outer);
    expect(outer).not.toHaveBeenCalled();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(button().getAttribute("aria-label")).toBe("Brand: JBL");
  });

  it("clears a red 'please choose' message once something is chosen", () => {
    mount(brands.slice(0, 4));
    showFieldProblem("s", "Choose one");
    expect(document.querySelector(".field-problem-text")).not.toBeNull();
    act(() => button().click());
    act(() => document.querySelectorAll<HTMLElement>('[role="option"]')[1].click());
    expect(document.querySelector(".field-problem-text")).toBeNull();
  });
});

describe("logoSources", () => {
  it("asks for a small copy first and keeps the original as the fallback", () => {
    const url = "https://x.supabase.co/functions/v1/catalog-media?model=product.public.category&id=25&field=cover_image&v=2026-08-06";
    expect(logoSources(url)).toEqual(["https://x.supabase.co/storage/v1/render/image/public/product-media/product.public.category/25/cover_image/2026-08-06?width=96&height=96&resize=contain", url]);
    expect(logoSources("/local.png")).toEqual(["/local.png"]);
  });
});
