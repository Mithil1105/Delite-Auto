import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("../../lib/supabaseClient", () => ({ supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) }, auth: { onAuthStateChange: () => {}, getUser: async () => ({ error: null }), signOut: async () => {} } } }));

import { callApi, captureReads, functionPath, readCache } from "./transport";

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
    expect(functionPath("dealer-portal", "me.extra", { part: "featured" })).toBe("dealer-portal");
    expect(functionPath("dealer-portal", "me.extra", { part: "numbers" })).toContain("ap-northeast-1");
    expect(functionPath("dealer-portal", "orders.place", {})).toBe("dealer-portal");
    for (const action of ["website.products", "website.allProducts", "website.setVisible", "products.archive"]) expect(functionPath("admin-dealers", action, {})).toBe("admin-dealers");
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

describe("what is remembered", () => {
  it("remembers the Products page and the recycle bin, and a question about open orders forgets nothing", async () => {
    invoke.mockReset();
    invoke.mockResolvedValue({ data: {}, error: null });
    for (const action of ["website.products", "website.allProducts", "products.bin"]) expect(captureReads(() => callApi("admin-dealers", action, {})).key).toContain(action);
    readCache.set("x", 1);
    await callApi("admin-dealers", "website.openOrders", { templateId: 1 });
    expect(captureReads(() => callApi("admin-dealers", "website.openOrders", {})).key).toBeNull();
    expect(readCache.get("x")).toBe(1);
    await callApi("admin-dealers", "website.setVisible", { templateId: 1, visible: true });
    expect(readCache.has("x")).toBe(false);
  });
});

describe("asking ahead", () => {
  const read = () => callApi("dealer-portal", "support.list", {});
  beforeEach(() => invoke.mockReset());

  it("a screen that opens meanwhile shares the answer; a reload asks anew", async () => {
    invoke.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return { data: { ok: 1 }, error: null };
    });
    const ahead = captureReads(read, "ahead").promise;
    const screen = captureReads(read).promise;
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(await screen).toEqual({ ok: 1 });
    await ahead;
    await Promise.all([captureReads(read, "ahead").promise, captureReads(read, "fresh").promise]);
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("changing the cart forgets only the cart", async () => {
    invoke.mockResolvedValue({ data: {}, error: null });
    const cart = captureReads(() => callApi("dealer-portal", "cart.get")).key!;
    const list = captureReads(read).key!;
    readCache.set(cart, 1);
    readCache.set(list, 1);
    await callApi("dealer-portal", "cart.setItem", { variantId: 1, quantity: 2 });
    expect(readCache.has(cart)).toBe(false);
    expect(readCache.has(list)).toBe(true);
    await callApi("dealer-portal", "orders.place", {});
    expect(readCache.has(list)).toBe(false);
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
