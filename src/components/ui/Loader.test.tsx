// @vitest-environment jsdom
// One loading animation everywhere: the written Delite logo.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { Loader, LOADER_DELAY_MS, PageLoader, SplashLoader } from "./Loader";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const IMAGE = "/images/brand/delite-loader.webp";

describe("one loading animation", () => {
  it("is the same image before JavaScript loads", () => {
    for (const file of ["index.html", "dealer.html"]) expect(readFileSync(file, "utf8"), file).toContain(IMAGE);
  });

  it("is for whole pages only, after a wait, one at a time", async () => {
    vi.useFakeTimers();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<><PageLoader /><PageLoader /></>));
    const visible = () => [...host.querySelectorAll('[role="status"]')].filter((el) => !el.classList.contains("invisible")).length;
    expect(visible()).toBe(0);
    await act(async () => { vi.advanceTimersByTime(LOADER_DELAY_MS); });
    expect(visible()).toBe(1);
    expect(host.querySelector("img")?.getAttribute("src")).toBe(IMAGE);
    await act(async () => root.unmount());
    vi.useRealTimers();
  });

  it("cards and sections show plain text, with no animation", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<Loader label="Loading products…" />));
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toBe("Loading products…");
    await act(async () => root.unmount());
  });
});

describe("splash screen", () => {
  it("is the animation, title and label", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<SplashLoader title="Delite Admin" label="Opening the admin panel…" />));
    expect(host.querySelector(".delite-loader img")).not.toBeNull();
    expect(host.querySelector(".delite-loader.invisible")).toBeNull();
    expect(host.textContent).toContain("Opening the admin panel");
    await act(async () => root.unmount());
  });
});
