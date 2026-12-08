// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const row = (variantId: number, name: string) => ({ variantId, templateId: variantId, sku: null, name });
vi.mock("./adminDealerApi", () => ({
  adminDealers: { catalog: async () => ({ rows: [row(1, "Floor mats"), row(2, "Android player"), row(3, "Seat cover")], totalPages: 1 }) },
}));
vi.mock("./GridProduct", () => ({ useProductImages: () => new Map() }));

import { bulkPrice, BulkPricingModal } from "./BulkPricing";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("bulk pricing", () => {
  it("raises and lowers by percentage or rupees, never to zero or below", () => {
    expect(bulkPrice(30000, "percentUp", 10)).toBe(33000);
    expect(bulkPrice(30000, "percentDown", 2.5)).toBe(29250);
    expect(bulkPrice(30000, "amountUp", 99.5)).toBe(39950);
    expect(bulkPrice(30000, "amountDown", 100)).toBe(20000);
    expect(bulkPrice(10000, "amountDown", 100)).toBeNull();
  });

  it("selects the priced products and hands back their new prices", async () => {
    const onApply = vi.fn();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const prices: Record<number, number | null> = { 1: 30000, 2: 10000, 3: null };
    await act(async () => root.render(<BulkPricingModal dealerId="d1" initial={[]} priceOf={(r) => prices[r.variantId]} onClose={() => {}} onApply={onApply} />));

    const all = [...host.querySelectorAll("label")].find((l) => l.textContent?.startsWith("Select all"))!;
    expect(all.textContent).toBe("Select all 2 products");
    await act(async () => all.querySelector("input")!.click());
    await act(async () => type(host.querySelector<HTMLInputElement>("#bulk-value")!, "10"));
    const apply = [...host.querySelectorAll("button")].find((b) => b.textContent === "Set 2 new prices")!;
    await act(async () => apply.click());

    expect(onApply.mock.calls[0][0].map((c: { row: { variantId: number }; pricePaise: number }) => [c.row.variantId, c.pricePaise])).toEqual([[1, 33000], [2, 11000]]);
    await act(async () => root.unmount());
  });
});
