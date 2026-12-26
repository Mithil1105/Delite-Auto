import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseConnectedSites, PORTAL_PAGES, portalLinkBase, slugFromPath } from "./portalAddress.ts";

const SHARED = "https://www.deliteauto.com/dealer";

describe("dealer-name addresses", () => {
  it("reads the name from the path and never mistakes a portal page for a dealer", () => {
    expect(slugFromPath("/dealer/gautam-bhai")).toBe("gautam-bhai");
    expect(slugFromPath("/dealer/Gautam-Bhai/orders/1")).toBe("gautam-bhai");
    for (const path of ["/dealer", "/dealer/", "/dealer/a", "/dealers/apex", "/admin/dealers/apex", ...PORTAL_PAGES.map((p) => `/dealer/${p}`)]) expect(slugFromPath(path), path).toBeNull();
  });

  it("reserves every page the portal has", () => {
    const app = readFileSync("src/dealer/DealerApp.tsx", "utf8");
    const pages = [...app.matchAll(/<Route path="([a-z-]+)/g)].map((m) => m[1]);
    expect(pages.length).toBeGreaterThan(10);
    expect([...new Set(pages)].filter((p) => !PORTAL_PAGES.includes(p))).toEqual([]);
  });

  it("sends links only to a website that is ready", () => {
    const mats = { slug: "apex", site: "4nmats" as const };
    expect(portalLinkBase(mats, [], SHARED)).toBe(SHARED);
    expect(portalLinkBase(mats, ["delite"], SHARED)).toBe(`${SHARED}/apex`);
    expect(portalLinkBase(mats, ["delite", "4nmats"], SHARED)).toBe("https://4nmats.com/dealer/apex");
    expect(portalLinkBase({ slug: "apex" }, ["delite", "4nmats"], SHARED)).toBe(`${SHARED}/apex`);
    expect(portalLinkBase({ slug: null, site: "4nmats" }, ["delite", "4nmats"], SHARED)).toBe(SHARED);
    expect(parseConnectedSites(" delite, 4nmats ,evil")).toEqual(["delite", "4nmats"]);
    expect(parseConnectedSites(undefined)).toEqual([]);
  });
});
