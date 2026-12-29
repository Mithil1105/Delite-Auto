// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/analytics/client", () => ({ track: vi.fn() }));
vi.mock("../hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));
vi.mock("../services/cms/publishedCmsService", () => ({ mediaPublicUrl: (path: string) => `/media/${path}` }));

import { Hero } from "./Hero";

const BUILT_IN = "/images/hero/delitefied-suv-golden-hour-cropped.png";
let probes: { src: string; naturalWidth: number; naturalHeight: number; onload?: () => void; onerror?: () => void }[] = [];
let host: HTMLDivElement;
let root: Root;

const show = (props: Parameters<typeof Hero>[0]) => act(async () => root.render(<MemoryRouter><Hero {...props} /></MemoryRouter>));
const photo = () => host.querySelector("img")?.getAttribute("src") ?? null;
const finish = (how: "onload" | "onerror") => act(async () => probes[probes.length - 1][how]?.());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("Image", class { src = ""; naturalWidth = 1600; naturalHeight = 900; constructor() { probes.push(this as never); } });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 400, height: 225 } as DOMRect);
  probes = [];
  localStorage.clear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("homepage banner", () => {
  it("never shows the built-in picture before the published one", async () => {
    await show({ status: "loading" });
    expect(photo()).toBeNull();
    await show({ status: "ready", imageStoragePath: "new.png" });
    expect(photo()).toBeNull();
    await finish("onload");
    expect(photo()).toBe("/media/new.png");
  });

  it("starts with the banner shown last time, then changes once to a newly published one", async () => {
    localStorage.setItem("home-hero", JSON.stringify({ src: "/media/old.png", w: 1600, h: 900 }));
    await show({ status: "loading" });
    expect(photo()).toBe("/media/old.png");
    await show({ status: "ready", imageStoragePath: "new.png" });
    expect(photo()).toBe("/media/old.png");
    await finish("onload");
    expect(photo()).toBe("/media/new.png");
    expect(localStorage.getItem("home-hero")).toContain("/media/new.png");
  });

  it("uses the built-in picture when nothing is published, it can't load, or the content can't be read", async () => {
    await show({ status: "ready" });
    expect(photo()).toBe(BUILT_IN);
    await show({ status: "ready", imageStoragePath: "broken.png" });
    await finish("onerror");
    expect(photo()).toBe(BUILT_IN);
    await show({ status: "failed" });
    expect(photo()).toBe(BUILT_IN);
  });

  it("keeps the last banner when the content can't be read", async () => {
    localStorage.setItem("home-hero", JSON.stringify({ src: "/media/old.png", w: 1600, h: 900 }));
    await show({ status: "failed" });
    expect(photo()).toBe("/media/old.png");
  });

  it("does not remember an admin preview", async () => {
    await show({ imageStoragePath: "draft.png" });
    await finish("onload");
    expect(photo()).toBe("/media/draft.png");
    expect(localStorage.getItem("home-hero")).toBeNull();
  });
});
