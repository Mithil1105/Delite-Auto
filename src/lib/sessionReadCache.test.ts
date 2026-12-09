// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./supabaseClient", () => ({ supabase: null }));
import { clearPrivateReads, readPrivate, writePrivate } from "./sessionReadCache";

beforeEach(() => {
  clearPrivateReads();
  sessionStorage.clear();
});

describe("private read cache", () => {
  it("returns what was written, and keeps it in sessionStorage (never localStorage)", () => {
    writePrivate("admin:orders:1", { rows: [1, 2], total: 2 });
    expect(readPrivate("admin:orders:1")).toEqual({ rows: [1, 2], total: 2 });
    expect(Object.keys(sessionStorage).some((k) => k.includes("admin:orders:1"))).toBe(true);
    expect(Object.keys(localStorage)).toHaveLength(0);
  });

  it("survives a page refresh (memory lost, sessionStorage kept)", async () => {
    writePrivate("k", "value");
    // a refresh empties memory only: read through a fresh copy of the module
    vi.resetModules();
    const fresh = await import("./sessionReadCache");
    expect(fresh.readPrivate("k")).toBe("value");
  });

  it("forgets entries older than 15 minutes", () => {
    vi.useFakeTimers();
    writePrivate("k", "old");
    vi.advanceTimersByTime(16 * 60 * 1000);
    expect(readPrivate("k")).toBeUndefined();
    vi.useRealTimers();
  });

  it("clears by prefix and clears everything", () => {
    writePrivate("dealer:a", 1);
    writePrivate("admin:b", 2);
    clearPrivateReads("dealer:");
    expect(readPrivate("dealer:a")).toBeUndefined();
    expect(readPrivate("admin:b")).toBe(2);
    clearPrivateReads();
    expect(readPrivate("admin:b")).toBeUndefined();
  });
});
