// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { OrderItemImages } from "./OrderItemImages";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("order line preview", () => {
  it("opens from the product name, and Escape closes only the preview", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const outerEscape = vi.fn(); // the admin order dialog's own Escape handler
    document.addEventListener("keydown", outerEscape);
    await act(async () => root.render(<OrderItemImages name="Floor mat" imageUrl="/a.jpg" media={[{ id: "1", url: "/b.jpg", alt: "back" }]}>Floor mat</OrderItemImages>));
    const dialog = () => document.querySelector('[role="dialog"]');

    await act(async () => void [...host.querySelectorAll("span")].find((s) => s.textContent === "Floor mat")!.click());
    expect(dialog()?.querySelectorAll("img").length).toBe(3); // large picture + two thumbnails

    await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()).toBeNull();
    expect(outerEscape).not.toHaveBeenCalled();

    document.removeEventListener("keydown", outerEscape);
    act(() => root.unmount());
    host.remove();
  });

  it("cannot be opened when there is no picture", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<OrderItemImages name="Floor mat" imageUrl={null} />));
    expect(host.querySelector("button")!.disabled).toBe(true);
    act(() => root.unmount());
    host.remove();
  });
});
