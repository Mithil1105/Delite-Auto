// @vitest-environment jsdom
// One loader look everywhere: always the brand red (never a dealer's accent colour, which is indigo on the admin
// dealer pages), and the splash screen is the ring alone, with the thin top bar hidden behind it.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Loader, SplashLoader } from "./Loader";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const css = readFileSync("src/index.css", "utf8");
const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} rule exists`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
};

describe("loader colour", () => {
  it("is the same red in every loader, whatever accent the page sets", () => {
    expect(css).toMatch(/:root\s*\{\s*--loader-color:\s*#e11d26;/);
    for (const selector of [".top-progress > span", ".loader-ring", ".splash-mark > span"]) {
      const body = rule(selector);
      expect(body, selector).toContain("var(--loader-color)");
      expect(body, selector).not.toContain("--dealer-accent");
    }
  });

  it("matches the screen shown before JavaScript loads", () => {
    for (const file of ["index.html", "dealer.html"]) expect(readFileSync(file, "utf8"), file).toContain("border-top-color: #e11d26");
  });
});

describe("splash screen", () => {
  it("is the ring, title and label with no sliding bar, and hides the top bar while it shows", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<SplashLoader title="Delite Admin" label="Opening the admin panel…" />));
    expect(host.querySelector(".splash-mark")).not.toBeNull();
    expect(host.querySelector(".splash-bar")).toBeNull();
    expect(host.textContent).toContain("Opening the admin panel");
    expect(document.body.classList.contains("has-splash")).toBe(true);
    expect(css).toMatch(/\.has-splash \.top-progress\s*\{\s*display:\s*none/);
    await act(async () => root.unmount());
    expect(document.body.classList.contains("has-splash")).toBe(false);
  });

  it("the in-page loader is the same ring", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<Loader label="Loading products…" />));
    expect(host.querySelector(".splash-mark.loader-mark")).not.toBeNull();
    await act(async () => root.unmount());
  });
});
