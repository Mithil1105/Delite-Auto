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
    expect(functionPath("dealer-portal", "catalog.index", {})).toBe("dealer-portal");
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

describe("Preview as dealer", () => {
  beforeEach(() => invoke.mockReset());

  it("answers the portal's reads from the admin-only action, and refuses anything that would change something", async () => {
    const { setDealerPreview } = await import("./transport");
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    setDealerPreview("d-1");
    try {
      await callApi("dealer-portal", "orders.list", { page: 2 });
      const [path, opts] = invoke.mock.calls[0] as [string, { body: { action: string; payload: Record<string, unknown> } }];
      expect(path.startsWith("admin-dealers")).toBe(true);
      expect(opts.body).toEqual({ action: "preview.read", payload: { dealerId: "d-1", readAction: "orders.list", readPayload: { page: 2 } } });
      await expect(callApi("dealer-portal", "cart.setItem", { variantId: 1, quantity: 1 })).rejects.toThrow(/preview/i);
      await expect(callApi("dealer-portal", "orders.place", {})).rejects.toThrow(/preview/i);
      expect(invoke).toHaveBeenCalledTimes(1);
    } finally {
      setDealerPreview(null);
    }
    invoke.mockClear();
    await callApi("dealer-portal", "orders.list", {});
    expect((invoke.mock.calls[0] as [string])[0].startsWith("dealer-portal")).toBe(true); // back to normal after the preview closes
  });
});
