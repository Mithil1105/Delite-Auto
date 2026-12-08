// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { OrderTimeline } from "./OrderTimeline";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
let cleanup = () => {};
afterEach(() => cleanup());

async function show(n: number) {
  const items = Array.from({ length: n }, (_, i) => ({ at: "2026-12-07T10:00:00Z", event: `step ${i + 1}`, by: "admin", newValue: null }));
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  await act(async () => root.render(<OrderTimeline items={items} dotClass="x">{(t) => <span>{t.event}</span>}</OrderTimeline>));
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  const rows = () => [...el.querySelectorAll("li")].map((li) => li.textContent);
  const toggle = () => el.querySelector("button");
  return { rows, toggle };
}

describe("OrderTimeline", () => {
  it("shows the latest four, then everything, then four again", async () => {
    const t = await show(15);
    expect(t.rows()).toEqual(["step 12", "step 13", "step 14", "step 15"]);
    expect(t.toggle()!.textContent).toContain("View more (11 earlier)");
    await act(async () => t.toggle()!.click());
    expect(t.rows()).toHaveLength(15);
    expect(t.toggle()!.textContent).toContain("View less");
    await act(async () => t.toggle()!.click());
    expect(t.rows()).toHaveLength(4);
  });

  it("has no button for a short timeline", async () => {
    const t = await show(5);
    expect(t.rows()).toHaveLength(5);
    expect(t.toggle()).toBeNull();
  });
});
