// @vitest-environment jsdom
// One loading animation everywhere: the written Delite logo.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { InlineLoader, Loader, LoaderChip, SplashLoader } from "./Loader";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("src/index.css", "utf8");
const IMAGE = "/images/brand/delite-loader.webp";

describe("one loading animation", () => {
  it("is the same image before JavaScript loads", () => {
    for (const file of ["index.html", "dealer.html"]) expect(readFileSync(file, "utf8"), file).toContain(IMAGE);
  });

  it("is used by the page loader, the inline loader and the top tag", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<><Loader label="Loading products…" /><InlineLoader /><LoaderChip /></>));
    expect([...host.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual([IMAGE, IMAGE, IMAGE]);
    await act(async () => root.unmount());
  });
});

describe("splash screen", () => {
  it("is the animation, title and label, and hides the top tag while it shows", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<SplashLoader title="Delite Admin" label="Opening the admin panel…" />));
    expect(host.querySelector(".delite-loader img")).not.toBeNull();
    expect(host.textContent).toContain("Opening the admin panel");
    expect(document.body.classList.contains("has-splash")).toBe(true);
    expect(css).toMatch(/\.has-splash \.loader-chip\s*\{\s*display:\s*none/);
    await act(async () => root.unmount());
    expect(document.body.classList.contains("has-splash")).toBe(false);
  });
});
