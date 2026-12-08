// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dealerApi, type CatalogProduct, type CatalogVariant } from "../lib/dealerApi";
import { RequestNow } from "./RequestNow";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const variant = { variantId: 1, name: "Head unit", sku: "HU-1", attributes: [], orderable: true } as unknown as CatalogVariant;
const product = { templateId: 9, name: "Head unit", sku: "HU-1", variants: [variant] } as unknown as CatalogProduct;

let cleanup = () => {};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open(quantity: number) {
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  act(() =>
    root.render(
      <MemoryRouter>
        <RequestNow product={product} variant={variant} quantity={quantity} />
      </MemoryRouter>,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  act(() => el.querySelector("button")!.click());
  const field = <T extends HTMLElement>(id: string) => el.querySelector(`#${id}`) as T;
  const type = (id: string, value: string) =>
    act(() => {
      const node = field<HTMLInputElement>(id);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value")!.set!.call(node, value);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const submit = () => act(async () => void el.querySelector("form")!.requestSubmit());
  return { el, field, type, submit };
}

describe("Request now", () => {
  it("sends the product, quantity and message as an enquiry", async () => {
    const send = vi.spyOn(dealerApi, "createSupportRequest").mockResolvedValue({ request: { number: "SR-7" } } as never);
    const f = open(4);
    expect(f.field<HTMLInputElement>("request-qty").value).toBe("4");
    f.type("request-note", "Before Friday");
    await f.submit();
    expect(send).toHaveBeenCalledWith({ category: "other", priority: "normal", subject: "Request: Head unit", description: "Product: Head unit\nSKU: HU-1\nQuantity: 4\nNote: Before Friday" });
    expect(f.el.querySelector('[role="status"]')!.textContent).toContain("SR-7");
  });

  it("asks for a quantity instead of sending an empty one", async () => {
    const send = vi.spyOn(dealerApi, "createSupportRequest");
    const f = open(1);
    f.type("request-qty", "");
    await f.submit();
    expect(f.el.querySelector('[role="alert"]')!.textContent).toMatch(/quantity/i);
    expect(send).not.toHaveBeenCalled();
  });
});
