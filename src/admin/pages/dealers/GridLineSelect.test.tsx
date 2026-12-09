// @vitest-environment jsdom
// Clicking the empty space of a grid row ticks it; clicking a box, button or label inside it does not.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("./adminDealerApi", () => ({ adminDealers: {} }));
vi.mock("./GridProduct", () => ({ useProductImages: () => new Map(), ProductDialog: () => null }));

import { GridLine } from "./DealerCatalog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = { variantId: 7, templateId: 7, name: "Wrench set", sku: "W-7", publicPricePaise: 700000, availableInOdoo: true, isVisible: true, minQty: 2, state: "draft_only", draftPrice: null, activePrice: null } as never;

async function setup() {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const calls = { select: vi.fn(), open: vi.fn(), history: vi.fn(), edit: vi.fn(), access: vi.fn() };
  await act(async () =>
    root.render(
      <table><tbody><GridLine row={row} image={null} edit={undefined} selected={false} onSelect={calls.select} onOpen={calls.open} onHistory={calls.history} onEdit={calls.edit} onAccess={calls.access} onPaste={() => {}} /></tbody></table>,
    ),
  );
  return { host, root, calls };
}
const click = (el: Element) => act(async () => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));

describe("grid row selection", () => {
  it("ticks the row when its empty space or plain text is clicked", async () => {
    const { host, root, calls } = await setup();
    await click(host.querySelectorAll("td")[2]); // the public price cell
    await click(host.querySelector("tr")!);
    expect(calls.select).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
  });

  it("leaves the boxes, buttons and labels to do their own job", async () => {
    const { host, root, calls } = await setup();
    // The tick box has its own handler: one click is one toggle, not two (its own plus the row's).
    await click(host.querySelector('input[type="checkbox"][aria-label="Select Wrench set"]')!);
    expect(calls.select).toHaveBeenCalledTimes(1);
    await click(host.querySelector("#price-7")!);
    await click(host.querySelector("#basis-7")!);
    await click(host.querySelector('input[type="date"]')!);
    await click(host.querySelector('[aria-label="View Wrench set"]')!);
    await click(host.querySelector('[aria-label="Price history for Wrench set"]')!);
    await click(host.querySelector("label")!);
    expect(calls.select).toHaveBeenCalledTimes(1);
    expect(calls.open).toHaveBeenCalledTimes(1);
    expect(calls.history).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it("does not tick the row while the admin is selecting text", async () => {
    const { host, root, calls } = await setup();
    const range = document.createRange();
    range.selectNodeContents(host.querySelector("td:nth-child(3)")!);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    await click(host.querySelectorAll("td")[2]);
    expect(calls.select).not.toHaveBeenCalled();
    window.getSelection()!.removeAllRanges();
    await act(async () => root.unmount());
  });
});
