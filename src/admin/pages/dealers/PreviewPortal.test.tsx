// @vitest-environment jsdom
// "Preview as dealer" is the dealer portal itself (Overview, My Catalogue, Orders, Support, Account), read-only.
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("../../../lib/supabaseClient", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, auth: { onAuthStateChange: () => {}, getUser: async () => ({ data: {}, error: null }), signOut: async () => undefined }, channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }), removeChannel: () => undefined } }));

import { PreviewModal } from "./DealerPreview";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const product = { templateId: 7, name: "Socket wrench set", sku: "SW1", imageUrl: null, categories: ["CAR"], variants: [], fromPricePaise: 400000 };
const answers: Record<string, unknown> = {
  "me.essential": { dealer: { id: "d-1", code: "D-1", displayName: "Apex Traders", legalName: "Apex", status: "active", portalSlug: null }, user: { email: "o@apex.test", name: "Asha", orderSoundsEnabled: true }, branding: null, terms: { purchaseMethod: "prepaid", paymentTerms: null, shippingLabel: "Standard" }, support: { name: null, email: null, phone: null }, cartLines: 0 },
  "me.extra": { credit: null, offers: [], stats: { assignedProducts: 1, orderableProducts: 1, totalOrders: 0, openOrders: 0 }, recentOrders: [], featured: [] },
  "catalog.list": { items: [product], page: 1, pageSize: 12, total: 1, totalPages: 1 },
  "catalog.categories": { categories: [] },
  "orders.list": { page: 1, pageSize: 20, total: 0, totalPages: 1, rows: [] },
  "support.list": { requests: [] },
  "team.list": { canManage: false, users: [] },
};

beforeEach(() => {
  document.body.innerHTML = "";
  invoke.mockReset();
  invoke.mockImplementation(async (_path: string, opts: { body: { action: string; payload: { readAction: string } } }) => {
    const key = opts.body.payload.readAction;
    return key in answers ? { data: answers[key], error: null } : { data: null, error: { message: `unexpected ${key}` } };
  });
});

const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 600)); });

describe("preview as dealer", () => {
  it("shows the portal's own Overview, then My Catalogue, inside the pop-up", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<PreviewModal dealerId="d-1" email="o@apex.test" onClose={() => undefined} />));
    await wait();
    const text = () => document.body.textContent ?? "";
    expect(text()).toContain("Apex Traders");
    for (const item of ["Overview", "My Catalogue", "Orders", "Support", "Account"]) expect(text()).toContain(item);
    expect(text()).toContain("Products available"); // the portal's own Overview tiles
    expect(text()).not.toContain("Sign out");

    await act(async () => [...document.querySelectorAll("a")].find((a) => a.textContent?.includes("My Catalogue"))!.click());
    await wait();
    expect(text()).toContain("Socket wrench set");
    expect(window.location.pathname).toBe("/"); // the admin's own address never moved
    expect(invoke.mock.calls.every((c) => (c[0] as string).startsWith("admin-dealers"))).toBe(true); // nothing went to the dealer API
    await act(async () => root.unmount());
  });

  it("also works when the page mounts it twice (development), with no sign-in or sign-out screen", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<StrictMode><PreviewModal dealerId="d-1" email="o@apex.test" onClose={() => undefined} /></StrictMode>));
    await wait();
    const text = document.body.textContent ?? "";
    expect(text).toContain("Apex Traders");
    expect(text).not.toContain("No dealer access");
    expect(text).not.toContain("Sign out");
    expect(invoke.mock.calls.every((c) => (c[0] as string).startsWith("admin-dealers"))).toBe(true);
    await act(async () => root.unmount());
  });
});
