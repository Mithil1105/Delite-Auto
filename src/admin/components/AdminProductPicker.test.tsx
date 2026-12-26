// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminProductPicker } from "./AdminProductPicker";

vi.mock("../../services/catalog/catalogService", () => ({
  catalogService: { getProductsPage: () => Promise.resolve({ items: [], total: 0, totalPages: 0 }) },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const onChange = vi.fn();

beforeEach(async () => {
  onChange.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<AdminProductPicker selectedIds={[11, 22, 33]} onChange={onChange} />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const positions = () => [...host.querySelectorAll<HTMLInputElement>('input[type="number"]')];
const rows = () => [...host.querySelectorAll<HTMLElement>('[data-testid="picked-product"]')];
const drag = (type: string, row: HTMLElement) => act(() => void row.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })));
const typePosition = (index: number, value: string) => {
  const input = positions()[index];
  act(() => {
    input.value = value;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
};

describe("AdminProductPicker ordering", () => {
  it("moves a product to the typed position", () => {
    typePosition(2, "1");
    expect(onChange).toHaveBeenCalledWith([33, 11, 22]);
  });

  it("keeps a too-large position inside the list, and ignores an empty one", () => {
    typePosition(0, "");
    expect(onChange).not.toHaveBeenCalled();
    typePosition(0, "99");
    expect(onChange).toHaveBeenCalledWith([22, 33, 11]);
  });

  it("moves a product by dragging it onto another", () => {
    drag("dragstart", rows()[0]);
    drag("dragover", rows()[2]);
    drag("drop", rows()[2]);
    expect(onChange).toHaveBeenCalledWith([22, 33, 11]);
  });
});
