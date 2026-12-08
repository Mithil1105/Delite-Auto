// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { groupRupees, PriceInput } from "./PriceInput";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("groupRupees", () => {
  it("groups the Indian way and leaves decimals as typed", () => {
    expect(["900", "18000.00", "100000", "1800000.5", "18000.", ""].map(groupRupees)).toEqual(["900", "18,000.00", "1,00,000", "18,00,000.5", "18,000.", ""]);
    expect(groupRupees("12a")).toBe("12a");
  });
});

describe("PriceInput", () => {
  it("shows commas, reports a plain number and keeps the cursor where it was", () => {
    let latest = "18000";
    function Box() {
      const [value, setValue] = useState(latest);
      return <PriceInput value={value} onChange={(v) => { latest = v; setValue(v); }} />;
    }
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    act(() => root.render(<Box />));
    const input = host.querySelector("input")!;
    expect(input.value).toBe("18,000");

    // Type "5" right after the leading "1".
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "158,000");
      input.setSelectionRange(2, 2);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(latest).toBe("158000");
    expect(input.value).toBe("1,58,000");
    expect(input.selectionStart).toBe(3); // still just after the "5"

    act(() => root.unmount());
    host.remove();
  });
});
