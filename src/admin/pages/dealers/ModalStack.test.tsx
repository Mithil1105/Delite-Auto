// @vitest-environment jsdom
// A window opened from another one: Esc closes only the top one.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./dealerAdminUi";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("stacked windows", () => {
  it("Esc closes the newest window and leaves the one under it open", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const outer = vi.fn();
    const inner = vi.fn();
    await act(async () => root.render(<><Modal title="Outer" onClose={outer}>a</Modal><Modal title="Inner" onClose={inner}>b</Modal></>));
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();

    await act(async () => root.render(<Modal title="Outer" onClose={outer}>a</Modal>));
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(outer).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it("uses the latest onClose without reopening", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const first = vi.fn();
    const second = vi.fn();
    await act(async () => root.render(<Modal title="A" onClose={first}>a</Modal>));
    await act(async () => root.render(<Modal title="A" onClose={second}>a</Modal>));
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});
