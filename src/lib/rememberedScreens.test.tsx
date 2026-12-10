// @vitest-environment jsdom
// Screens show what the tab last loaded at once, before the server has answered.
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every request stays unanswered, so anything on screen can only come from the cache.
const never = vi.hoisted(() => () => new Promise<never>(() => undefined));
vi.mock("./supabaseClient", () => {
  const query: Record<string, unknown> = {};
  for (const m of ["select", "ilike", "gte", "order"]) query[m] = () => query;
  query.range = never;
  return {
    supabase: {
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) },
      functions: { invoke: never },
      from: () => query,
      storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "x.png" } }) }) },
    },
  };
});
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("../admin/components/AdminToastProvider", () => ({ useAdminToast: () => ({ showToast: () => undefined }) }));
vi.mock("../admin/hooks/useActivityLog", () => ({ useActivityLog: () => ({ logActivity: () => undefined }) }));

import { clearPrivateReads, writePrivate } from "./sessionReadCache";
import AccountAddresses from "../pages/account/AccountAddresses";
import AccountOrderDetail from "../pages/account/AccountOrderDetail";
import AdminUsers from "../admin/pages/settings/AdminUsers";
import MediaLibrary from "../admin/pages/media/MediaLibrary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  clearPrivateReads();
  document.body.innerHTML = "";
});

const show = async (node: ReactNode, path = "/", route = "/") => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><Routes><Route path={route} element={node} /></Routes></MemoryRouter>));
  return host;
};

describe("remembered screens", () => {
  it("addresses", async () => {
    writePrivate("customer:addresses", [{ id: 1, label: "Home", line1: "12 Ring Road", line2: "", phone: "" }]);
    expect((await show(<AccountAddresses />)).textContent).toContain("12 Ring Road");
  });

  it("order detail, per order", async () => {
    writePrivate("customer:order:o1", { source: "delite", odooOrderName: "S00042", odooState: "sale", date: "2026-12-01", total: 100, tax: 0, lines: [], shippingAddress: null, hasInvoice: false, delivery: null, returnEligible: false, returnDeadline: null, payment: null });
    expect((await show(<AccountOrderDetail />, "/o/o1", "/o/:id")).textContent).toContain("S00042");
    expect((await show(<AccountOrderDetail />, "/o/o2", "/o/:id")).textContent).not.toContain("S00042");
  });

  it("admin users", async () => {
    writePrivate("admin:users", [{ id: "u1", fullName: "Asha Shah", email: "a@b.test", role: "support", status: "active", createdAt: "2026-12-01", lastSignInAt: null, mfaEnabled: false }]);
    expect((await show(<AdminUsers />)).textContent).toContain("Asha Shah");
  });

  it("media library", async () => {
    writePrivate(`admin:media:${JSON.stringify(["", "all"])}`, [{ id: "m1", storage_path: "p/banner.png", filename: "banner.png", mime_type: "image/png", size_bytes: 10, created_at: "2026-12-01" }]);
    expect((await show(<MediaLibrary />)).querySelector('img[alt="banner.png"]')).not.toBeNull();
  });
});
