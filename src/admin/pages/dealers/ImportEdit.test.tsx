// @vitest-environment jsdom
// Editing a row in the import preview: the change is sent to the server with the file (the server checks
// it and redraws the preview), "Edited" and "Undo edit" show, the import carries the edits, and search finds
// rows beyond the 200 that are drawn.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const importRow = (line: number) => ({
  line, sku: "", status: "ok", errors: [] as string[], productName: `Product ${line}`, productSku: `SKU-${line}`, publicPricePaise: 34000 + line, variantId: 1000 + line, assigned: true,
  currentPricePaise: null, newPricePaise: 10000 + line, taxBasis: "exclusive", tierQty: 1, minQty: 50, qtyMultiple: null, visible: null, priceChanged: true,
  changes: ["price"], startsAt: "2026-12-07T00:00:00", endsAt: null, note: null, action: "create", edited: false,
});
const fileRows = Array.from({ length: 300 }, (_, i) => importRow(i + 2));

const { previewSpy, commitSpy } = vi.hoisted(() => ({ previewSpy: vi.fn(), commitSpy: vi.fn() }));
vi.mock("./adminDealerApi", () => ({
  adminDealers: {
    importPreview: (...args: unknown[]) => previewSpy(...args),
    importCommit: (...args: unknown[]) => commitSpy(...args),
    catalog: async () => ({ rows: [], totalPages: 1 }),
  },
}));
vi.mock("./GridProduct", () => ({ useProductImages: () => new Map(), ProductDialog: () => null }));

import { ImportModal } from "./DealerCatalog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const button = (host: HTMLElement, text: string | RegExp) => [...host.querySelectorAll("button")].find((b) => (typeof text === "string" ? b.textContent?.trim() === text : text.test(b.textContent ?? "")));
const setValue = async (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string, event: "input" | "change" = "input") =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(event, { bubbles: true }));
  });

async function openWithPreview() {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const onDone = vi.fn();
  await act(async () => root.render(<ImportModal dealerId="d1" onClose={() => {}} onDone={onDone} />));
  await setValue(host.querySelector<HTMLTextAreaElement>("#csv-text")!, "id,price\n1,100");
  await act(async () => button(host, "Preview import")!.click());
  return { host, root, onDone };
}

beforeEach(() => {
  previewSpy.mockReset();
  commitSpy.mockReset();
  // Stands in for the server: it lays the edits over the file rows.
  previewSpy.mockImplementation(async (_dealer: string, _csv: string, edits: { line: number; price: string }[] = []) => {
    const rows = fileRows.map((r) => {
      const e = edits.find((x) => x.line === r.line);
      return e ? { ...r, newPricePaise: Math.round(Number(e.price) * 100), edited: true } : r;
    });
    return { fatal: null, rows, summary: { total: rows.length, ok: rows.length, errors: 0 } };
  });
  commitSpy.mockResolvedValue({ drafted: 300, assigned: 0, skipped: 0 });
});

describe("editing a row in the import preview", () => {
  it("blocks a bad price, sends a good one with the file, and marks the row Edited", async () => {
    const { host, root } = await openWithPreview();
    expect(previewSpy).toHaveBeenLastCalledWith("d1", "id,price\n1,100", []);

    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Edit line 2"]')!.click());
    const price = host.querySelector<HTMLInputElement>("#ie-2-price")!;
    expect(price.value).toBe("100.02");

    await setValue(price, "abc");
    expect(host.textContent).toContain("A positive amount");
    expect(button(host, "Save row")!.disabled).toBe(true);

    await setValue(price, "1250.50");
    await act(async () => button(host, "Save row")!.click());

    expect(previewSpy).toHaveBeenLastCalledWith("d1", "id,price\n1,100", [{ line: 2, price: "1250.50", tax: "exclusive", from: "2026-12-07", until: "", moq: "50" }]);
    expect(host.querySelector("#ie-2-price")).toBeNull();
    const row = [...host.querySelectorAll("tbody tr")][0];
    expect(row.textContent).toContain("Edited");
    expect(row.textContent).toContain("1,250.50");
    expect(host.textContent).toContain("1 row edited here");
    await act(async () => root.unmount());
  });

  it("Undo edit takes the change out and asks for the preview again", async () => {
    const { host, root } = await openWithPreview();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Edit line 2"]')!.click());
    await setValue(host.querySelector<HTMLInputElement>("#ie-2-price")!, "500");
    await act(async () => button(host, "Save row")!.click());
    await act(async () => button(host, "Undo edit")!.click());

    expect(previewSpy).toHaveBeenLastCalledWith("d1", "id,price\n1,100", []);
    expect([...host.querySelectorAll("tbody tr")][0].textContent).not.toContain("Edited");
    await act(async () => root.unmount());
  });

  it("imports with the edits", async () => {
    const { host, root } = await openWithPreview();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Edit line 3"]')!.click());
    await setValue(host.querySelector<HTMLInputElement>("#ie-3-price")!, "77");
    await act(async () => button(host, "Save row")!.click());
    await act(async () => button(host, /Import 300 rows/)!.click());

    expect(commitSpy).toHaveBeenCalledWith("d1", "id,price\n1,100", false, [{ line: 3, price: "77", tax: "exclusive", from: "2026-12-07", until: "", moq: "50" }]);
    await act(async () => root.unmount());
  });

  it("search finds a row that is not among the 200 drawn", async () => {
    const { host, root } = await openWithPreview();
    expect([...host.querySelectorAll("tbody tr")]).toHaveLength(200);
    expect(host.textContent).not.toContain("Product 290");

    await setValue(host.querySelector<HTMLInputElement>("#import-search")!, "Product 290");
    const drawn = [...host.querySelectorAll("tbody tr")];
    expect(drawn).toHaveLength(1);
    expect(drawn[0].textContent).toContain("Product 290");

    await setValue(host.querySelector<HTMLInputElement>("#import-search")!, "nothing like this");
    expect(host.textContent).toContain("No rows match");
    await act(async () => root.unmount());
  });
});

describe("import preview columns", () => {
  it("has the template's columns in its order, plus Result, and shows each row's values in them", async () => {
    const { host, root } = await openWithPreview();
    const headings = [...host.querySelectorAll("thead th")].map((th) => th.textContent?.trim()).slice(1); // the first column holds the tick boxes
    expect(headings).toEqual(["ID", "Product / Variant", "SKU", "Public ref. (₹)", "Dealer price (₹)", "Tax", "From", "Until", "MOQ", "Result"]);

    const cells = [...host.querySelectorAll("tbody tr")[0].querySelectorAll("td")].map((td) => td.textContent ?? "").slice(1);
    expect(cells[0]).toContain("#1002");
    expect(cells[1]).toContain("Product 2");
    expect(cells[2]).toBe("SKU-2");
    expect(cells[3]).toContain("340.02");
    expect(cells[4]).toContain("100.02");
    expect(cells[5]).toBe("excl. tax");
    expect(cells[6]).toBe("07-12-2026");
    expect(cells[7]).toBe("—");
    expect(cells[8]).toBe("50");
    expect(cells[9]).toContain("create");
    await act(async () => root.unmount());
  });

  it("cannot scroll sideways, and shows the old price when it changes", async () => {
    previewSpy.mockImplementationOnce(async () => ({ fatal: null, rows: [{ ...importRow(2), currentPricePaise: 310000 }], summary: { total: 1, ok: 1, errors: 0 } }));
    const { host, root } = await openWithPreview();
    const box = host.querySelector("table")!.parentElement!;
    expect(box.className).toContain("overflow-x-hidden");
    expect(host.querySelector("table")!.className).toContain("table-fixed");
    expect(host.querySelector("tbody")!.textContent).toContain("was ₹3,100.00");
    await act(async () => root.unmount());
  });
});

describe("Edit selected in the import preview", () => {
  const tick = (host: HTMLElement, line: number) => act(async () => host.querySelector<HTMLInputElement>(`[aria-label="Select line ${line}"]`)!.click());

  it("sets the same dates, MOQ and visibility on every ticked row with one fresh preview", async () => {
    const { host, root } = await openWithPreview();
    await tick(host, 2);
    await tick(host, 4);
    expect(host.textContent).toContain("2 selected");

    await act(async () => button(host, "Edit selected")!.click());
    await setValue(host.querySelector<HTMLSelectElement>("#be-from-mode")!, "set", "change");
    await setValue(host.querySelector<HTMLInputElement>("#be-from-day")!, "2026-11-01", "input");
    await setValue(host.querySelector<HTMLInputElement>("#be-moq")!, "12", "input");
    await setValue(host.querySelector<HTMLSelectElement>("#be-visible")!, "no", "change");
    expect(host.textContent).toContain("when you import");
    previewSpy.mockClear();
    await act(async () => button(host, /Apply to \d+ product/)!.click());

    expect(previewSpy).toHaveBeenCalledTimes(1);
    const sent = previewSpy.mock.calls[0][2] as Record<string, unknown>[];
    expect(sent).toEqual([
      { line: 2, price: "100.02", tax: "exclusive", from: "2026-11-01", until: "", moq: "12", visible: "no" },
      { line: 4, price: "100.04", tax: "exclusive", from: "2026-11-01", until: "", moq: "12", visible: "no" },
    ]);
    expect(host.querySelector('[role="dialog"][aria-label^="Edit 2 selected"]')).toBeNull();
    expect(host.textContent).toContain("2 rows edited");
    expect(host.textContent).not.toContain("2 selected");
    await act(async () => root.unmount());
  });

  it("clicking a row's empty space ticks it, and the header ticks every row, not just the 200 drawn", async () => {
    const { host, root } = await openWithPreview();
    await act(async () => host.querySelectorAll("tbody tr")[1].querySelectorAll("td")[3].dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(host.textContent).toContain("1 selected");

    await act(async () => host.querySelector<HTMLInputElement>('[aria-label="Select all rows"]')!.click());
    expect(host.textContent).toContain("300 selected");
    await act(async () => root.unmount());
  });

  it("the import carries the bulk edits (including visibility)", async () => {
    const { host, root } = await openWithPreview();
    await tick(host, 3);
    await act(async () => button(host, "Edit selected")!.click());
    await setValue(host.querySelector<HTMLSelectElement>("#be-visible")!, "no", "change");
    await act(async () => button(host, /Apply to \d+ product/)!.click());
    await act(async () => button(host, /Import 300 rows/)!.click());
    expect(commitSpy).toHaveBeenCalledWith("d1", "id,price\n1,100", false, [expect.objectContaining({ line: 3, visible: "no" })]);
    await act(async () => root.unmount());
  });

  it("keeps Visible when the same row is then edited on its own", async () => {
    const { host, root } = await openWithPreview();
    await tick(host, 2);
    await act(async () => button(host, "Edit selected")!.click());
    await setValue(host.querySelector<HTMLSelectElement>("#be-visible")!, "no", "change");
    await act(async () => button(host, /Apply to \d+ product/)!.click());
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Edit line 2"]')!.click());
    await setValue(host.querySelector<HTMLInputElement>("#ie-2-price")!, "88", "input");
    await act(async () => button(host, "Save row")!.click());
    expect((previewSpy.mock.calls.at(-1)![2] as Record<string, unknown>[])[0]).toMatchObject({ line: 2, price: "88", visible: "no" });
    await act(async () => root.unmount());
  });
});
