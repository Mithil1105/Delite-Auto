// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLASSIC_HOME,
  HOLD_MS,
  clear3DUnavailable,
  fallBackToClassicHome,
  is3DPath,
  is3DUnavailable,
  mark3DUnavailable,
  redirectIfUnavailable,
} from "./threeDFallback";

const at = (pathname: string, search = "") => ({ pathname, search, replace: vi.fn() });

describe("3D fallback to the classic home page", () => {
  beforeEach(() => window.localStorage.clear());

  it("knows which addresses are the 3D pages", () => {
    expect(is3DPath("/")).toBe(true);
    expect(is3DPath("/product")).toBe(true);
    expect(is3DPath("/product/")).toBe(true);
    expect(is3DPath("/product/some-slug")).toBe(false); // a store product page
    expect(is3DPath("/store")).toBe(false);
    expect(is3DPath("/shop")).toBe(false);
  });

  it("is off until a failure is recorded, then holds for HOLD_MS", () => {
    expect(is3DUnavailable()).toBe(false);
    mark3DUnavailable(1_000);
    expect(is3DUnavailable(1_000)).toBe(true);
    expect(is3DUnavailable(1_000 + HOLD_MS - 1)).toBe(true);
    expect(is3DUnavailable(1_000 + HOLD_MS)).toBe(false); // expires by itself
    clear3DUnavailable();
    expect(is3DUnavailable(1_001)).toBe(false);
  });

  it("sends the 3D pages to /store while 3D is off, and nothing else", () => {
    const home = at("/");
    expect(redirectIfUnavailable(home)).toBe(false); // 3D is fine: no redirect
    expect(home.replace).not.toHaveBeenCalled();

    mark3DUnavailable();
    for (const p of ["/", "/product"]) {
      const loc = at(p);
      expect(redirectIfUnavailable(loc)).toBe(true);
      expect(loc.replace).toHaveBeenCalledWith(CLASSIC_HOME);
    }
    const shop = at("/shop");
    expect(redirectIfUnavailable(shop)).toBe(false);
    expect(shop.replace).not.toHaveBeenCalled();
    const store = at("/store");
    expect(redirectIfUnavailable(store)).toBe(false); // never loops
  });

  it("?retry3d clears the hold and lets the 3D page load", () => {
    mark3DUnavailable();
    const loc = at("/", "?retry3d");
    expect(redirectIfUnavailable(loc)).toBe(false);
    expect(loc.replace).not.toHaveBeenCalled();
    expect(is3DUnavailable()).toBe(false);
  });

  it("falling back records the failure and opens /store", () => {
    const replace = vi.fn();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const real = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...real, replace } });
    try {
      fallBackToClassicHome("test");
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: real });
      warn.mockRestore();
    }
    expect(replace).toHaveBeenCalledWith(CLASSIC_HOME);
    expect(is3DUnavailable()).toBe(true);
  });

  it("carries on when storage is blocked", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(is3DUnavailable()).toBe(false);
    expect(() => mark3DUnavailable()).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
