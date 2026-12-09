// @vitest-environment jsdom
// "Edit selected": nothing is applied until a field is set; dates become unsaved grid edits; MOQ / visibility
// are sent to the server and the window says they are live.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const gridRow = (id: number, price: number | null) => ({ variantId: id, templateId: id, name: `Product ${id}`, sku: `S${id}`, draftPrice: null, activePrice: price === null ? null : { pricePaise: price, taxBasis: "exclusive", startsAt: null, endsAt: null } });
const allRows = [gridRow(1, 10000), gridRow(2, 20000), gridRow(3, null), gridRow(4, 40000)];

const { accessSpy } = vi.hoisted(() => ({ accessSpy: vi.fn() }));
vi.mock("./adminDealerApi", () => ({
  adminDealers: {
    catalog: async () => ({ rows: allRows, totalPages: 1, total: allRows.length }),
    updateAccessMany: (...args: unknown[]) => accessSpy(...args),
  },
}));
vi.mock("./GridProduct", () => ({ useProductImages: () => new Map(), ProductDialog: () => null }));

import { BulkEditModal } from "./BulkEditModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const current = (r: { variantId: number }) => {
  const row = allRows.find((x) => x.variantId === r.variantId)!;
  return { price: row.activePrice ? (row.activePrice.pricePaise / 100).toFixed(2) : "", basis: "exclusive" as const, from: "", to: "" };
};
const set = async (el: HTMLInputElement | HTMLSelectElement, value: string, event: "input" | "change") =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(event, { bubbles: true }));
  });
const apply = (host: HTMLElement) => [...host.querySelectorAll("button")].find((b) => /^Apply to/.test(b.textContent?.trim() ?? ""))!;

async function open(selected = [1, 2, 3]) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const onApply = vi.fn();
  await act(async () => root.render(<BulkEditModal dealerId="d1" selected={selected} current={current as never} onClose={() => {}} onApply={onApply} />));
  await act(async () => {});
  return { host, root, onApply };
}

beforeEach(() => accessSpy.mockReset().mockResolvedValue({ updated: 3, unchanged: 0, notAssigned: 0 }));

describe("Edit selected window", () => {
  it("applies nothing until a field is set", async () => {
    const { host, root } = await open();
    expect((apply(host) as HTMLButtonElement).disabled).toBe(true);
    expect(host.textContent).toContain("Choose what to change above");
    await act(async () => root.unmount());
  });

  it("turns one set of dates into unsaved edits for the products that have a price, and says what was skipped", async () => {
    const { host, root, onApply } = await open();
    await set(host.querySelector<HTMLSelectElement>("#be-from-mode")!, "set", "change");
    await set(host.querySelector<HTMLInputElement>("#be-from-day")!, "2026-11-01", "input");
    await set(host.querySelector<HTMLSelectElement>("#be-until-mode")!, "set", "change");
    await set(host.querySelector<HTMLInputElement>("#be-until-day")!, "2026-11-15", "input");

    expect(host.querySelector('[role="status"]')?.textContent).toContain("2 of 3 products will get unsaved");
    expect(host.querySelector('[role="status"]')?.textContent).toContain("1 with no price yet");
    await act(async () => apply(host).click());

    expect(accessSpy).not.toHaveBeenCalled();
    const res = onApply.mock.calls[0][0];
    expect(res.edits.map((e: any) => e.row.variantId)).toEqual([1, 2]);
    expect(res.edits[0].edit).toEqual({ price: "100.00", basis: "exclusive", from: "2026-11-01", to: "2026-11-15" });
    expect(res.access).toBeNull();
    await act(async () => root.unmount());
  });

  it("sends MOQ and visibility to the server, warns they are live, and blocks a bad MOQ", async () => {
    const { host, root, onApply } = await open([1, 2]);
    expect(host.textContent).toContain("Live straight away");
    await set(host.querySelector<HTMLInputElement>("#be-moq")!, "0", "input");
    expect(host.textContent).toContain("MOQ must be a whole number");
    expect((apply(host) as HTMLButtonElement).disabled).toBe(true);

    await set(host.querySelector<HTMLInputElement>("#be-moq")!, "12", "input");
    await set(host.querySelector<HTMLSelectElement>("#be-visible")!, "no", "change");
    await act(async () => apply(host).click());

    expect(accessSpy).toHaveBeenCalledWith("d1", [1, 2], { minQty: 12, isVisible: false });
    expect(onApply.mock.calls[0][0].access).toEqual({ updated: 3, unchanged: 0, notAssigned: 0 });
    await act(async () => root.unmount());
  });

  it("keeps the window open and shows the problem when the server refuses", async () => {
    accessSpy.mockRejectedValueOnce(new Error("boom"));
    const { host, root, onApply } = await open([1]);
    await set(host.querySelector<HTMLInputElement>("#be-moq")!, "5", "input");
    await act(async () => apply(host).click());
    expect(onApply).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Couldn't apply");
    await act(async () => root.unmount());
  });
});
