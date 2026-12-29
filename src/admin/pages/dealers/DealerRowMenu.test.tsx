// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const row = { id: "d1", dealerCode: "D-1", displayName: "Apex", legalName: "Apex", status: "active", logoPath: null, accentColor: null, ownerEmail: "o@t.test", assignedCount: 1, lastOrderAt: null, lastLoginAt: null, updatedAt: "2026-12-09T00:00:00Z", pendingOrder: null };
vi.mock("./adminDealerApi", () => ({ adminDealers: { list: async () => ({ rows: [row], total: 1, page: 1, pageSize: 100 }), securitySummary: async () => ({}) } }));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ adminRole: "owner" }) }));
vi.mock("../../../dealer/lib/realtime", () => ({ useAdminPendingOrdersRealtime: () => undefined }));
vi.mock("./dealerAdminUi", async (orig) => ({ ...(await orig<typeof import("./dealerAdminUi")>()), useAdminBase: () => "/admin" }));

import DealersList from "./DealersList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("the row menu is drawn outside the table, and Suspend asks first", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><DealersList /></MemoryRouter>));
  const button = host.querySelector<HTMLButtonElement>('[aria-label="Actions for Apex"]')!;
  const menu = () => document.querySelector('[role="menu"]');
  await act(async () => button.click());
  expect(menu()).not.toBeNull();
  expect(host.contains(menu())).toBe(false);
  await act(async () => { menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(menu()).toBeNull();
  await act(async () => button.click());
  await act(async () => { [...menu()!.querySelectorAll("button")].find((b) => b.textContent === "Suspend")!.click(); });
  expect(menu()).toBeNull();
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  await act(async () => root.unmount());
});
