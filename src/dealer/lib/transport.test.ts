import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("../../lib/supabaseClient", () => ({ supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) }, auth: { onAuthStateChange: () => {}, getUser: async () => ({ error: null }), signOut: async () => {} } } }));

import { callApi, functionPath } from "./transport";

describe("functionPath", () => {
  it("runs database-only actions next to the database", () => {
    expect(functionPath("admin-dealers", "dealers.get", {})).toBe("admin-dealers?forceFunctionRegion=ap-northeast-1");
    expect(functionPath("dealer-portal", "public.mobileSignIn", {})).toBe("dealer-portal?forceFunctionRegion=ap-northeast-1");
    expect(functionPath("admin-dealers", "catalog.get", { live: false })).toBe("admin-dealers?forceFunctionRegion=ap-northeast-1");
    expect(functionPath("dealer-portal", "orders.get", { id: "x", live: false })).toBe("dealer-portal?forceFunctionRegion=ap-northeast-1");
  });

  it("leaves Odoo-backed actions in the default region", () => {
    expect(functionPath("admin-dealers", "catalog.get", {})).toBe("admin-dealers");
    expect(functionPath("dealer-portal", "catalog.list", {})).toBe("dealer-portal");
    expect(functionPath("dealer-portal", "orders.place", {})).toBe("dealer-portal");
  });
});

describe("when the server gives no readable answer", () => {
  const unreadable = (status?: number) => ({ error: { context: status === undefined ? undefined : { status, json: () => Promise.reject(new Error("not json")) } } });
  beforeEach(() => invoke.mockReset());

  it("after a save, says the change may or may not have gone through (not 'check your connection')", async () => {
    invoke.mockResolvedValue(unreadable(546));
    await expect(callApi("admin-dealers", "prices.importCommit", {})).rejects.toThrow(/Refresh to see whether your change was saved/);
  });

  it("after a read, just asks to try again", async () => {
    invoke.mockResolvedValue(unreadable(504));
    await expect(callApi("admin-dealers", "dealers.list", {})).rejects.toThrow(/took too long to answer\. Please try again/);
  });

  it("still blames the connection when the server was never reached", async () => {
    invoke.mockResolvedValue(unreadable());
    await expect(callApi("admin-dealers", "dealers.list", {})).rejects.toThrow(/check your connection/);
  });
});
