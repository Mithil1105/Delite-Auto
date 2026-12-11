import { describe, expect, it } from "vitest";
import { mergeLandingContent, safeHref } from "./landingContent";

describe("landing content", () => {
  it("uses defaults when nothing is published", () => {
    const c = mergeLandingContent(undefined);
    expect(c.hero.title).toBe("Luxury car accessories");
    expect(c.interior.seatProduct).toEqual([418]);
    expect(c.nav.links.length).toBe(8);
  });

  it("overlays saved values and keeps defaults for the rest", () => {
    const c = mergeLandingContent({ hero: { title: "New" }, stats: { visible: false }, gps: { product: [] } });
    expect(c.hero.title).toBe("New");
    expect(c.hero.primaryLabel).toBe("Shop trending");
    expect(c.stats.visible).toBe(false);
    expect(c.gps.product).toEqual([]);
  });

  it("never lets a script link through", () => {
    expect(safeHref("javascript:alert(1)")).toBe("#");
    expect(safeHref("//evil.example")).toBe("#");
    expect(safeHref("/shop")).toBe("/shop");
    const c = mergeLandingContent({ nav: { links: [{ label: "x", href: "javascript:alert(1)" }] } });
    expect(c.nav.links[0].href).toBe("#");
  });
});
