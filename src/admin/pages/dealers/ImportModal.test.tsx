// @vitest-environment jsdom
// The import window with a big file: only part of the preview is drawn (errors first), a chosen file is
// shown as a name and row count instead of pouring into the text box, and "Saving…" shows while it works.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const importRow = (line: number, error = false) => ({
  line, sku: "", status: error ? "error" : "ok", errors: error ? ["Product was not found"] : [], productName: `Product ${line}`, variantId: 1000 + line, assigned: false,
  currentPricePaise: null, newPricePaise: 10000 + line, taxBasis: "exclusive", tierQty: 1, minQty: null, qtyMultiple: null, visible: null, priceChanged: true,
  changes: ["price"], startsAt: null, endsAt: null, note: null, action: "create",
});
const rows = [...Array.from({ length: 450 }, (_, i) => importRow(i + 2)), importRow(452, true), importRow(453, true)];

let finishCommit: (v: unknown) => void = () => {};
vi.mock("./adminDealerApi", () => ({
  adminDealers: {
    importPreview: async () => ({ fatal: null, rows, summary: { total: rows.length, ok: 450, errors: 2 } }),
    importCommit: () => new Promise((resolve) => (finishCommit = resolve)),
    catalog: async () => ({ rows: [], totalPages: 1 }),
  },
}));
vi.mock("./GridProduct", () => ({ useProductImages: () => new Map(), ProductDialog: () => null }));

import { ImportModal } from "./DealerCatalog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const button = (host: HTMLElement, text: string | RegExp) => [...host.querySelectorAll("button")].find((b) => (typeof text === "string" ? b.textContent?.trim() === text : text.test(b.textContent ?? "")))!;

async function open() {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const onDone = vi.fn();
  await act(async () => root.render(<ImportModal dealerId="d1" onClose={() => {}} onDone={onDone} />));
  return { host, root, onDone };
}

describe("import window with a big file", () => {
  it("draws 200 rows, errors first, and says how many there are", async () => {
    const { host, root } = await open();
    const box = host.querySelector<HTMLTextAreaElement>("#csv-text")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "id,price\n1,100");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button(host, "Preview import").click());

    expect(host.textContent).toContain("450 to import");
    const drawn = [...host.querySelectorAll("tbody tr")];
    expect(drawn).toHaveLength(200);
    expect(drawn[0].textContent).toContain("Product was not found");
    expect(drawn[1].textContent).toContain("Product was not found");
    expect(host.textContent).toContain("Showing 200 of 452 rows, errors first");
    await act(async () => root.unmount());
  });

  it("shows 'Saving…' while the import runs, then reports the result", async () => {
    const { host, root, onDone } = await open();
    const box = host.querySelector<HTMLTextAreaElement>("#csv-text")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "id,price\n1,100");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button(host, "Preview import").click());
    await act(async () => host.querySelector<HTMLInputElement>('label input[type="checkbox"]')!.click()); // "Skip the 2 invalid rows"
    await act(async () => button(host, /Import 450 rows/).click());

    expect(host.querySelector('[role="status"]')?.textContent).toContain("Saving 450 rows");
    await act(async () => finishCommit({ drafted: 450, assigned: 450, skipped: 2 }));
    expect(onDone).toHaveBeenCalledOnce();
    expect(onDone.mock.calls[0][0]).toContain("450 draft prices");
    await act(async () => root.unmount());
  });

  it("shows a chosen file as its name and row count, and Remove brings the text box back", async () => {
    const { host, root } = await open();
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const csv = ["id,price", ...Array.from({ length: 450 }, (_, i) => `${i + 1},100`)].join("\n");
    const file = new File([csv], "dummy.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => csv });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));

    expect(host.querySelector("#csv-text")).toBeNull();
    expect(host.textContent).toContain("dummy.csv");
    expect(host.textContent).toContain("450 rows");
    await act(async () => button(host, "Remove").click());
    expect(host.querySelector("#csv-text")).not.toBeNull();
    await act(async () => root.unmount());
  });
});
