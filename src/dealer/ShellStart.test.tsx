// @vitest-environment jsdom
// After a refresh the portal opens with what this tab last showed, and the server still has the last word.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

const { api, auth } = vi.hoisted(() => ({ api: { essential: vi.fn() }, auth: { userId: "u1" } }));
vi.mock("./DealerAuth", () => ({ useDealerAuth: () => ({ ready: true, signedIn: true, userId: auth.userId, signOut: () => {}, email: "a@t.test", mustChangePassword: false }) }));
vi.mock("./lib/realtime", () => ({ useDealerOrderRealtime: () => ({ reconnecting: false }), useDealerPortalRealtime: () => {} }));
vi.mock("./NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("./cart/DealerCartProvider", () => ({ DealerCartProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("../components/cart/CartButton", () => ({ CartButton: () => null }));
vi.mock("./lib/searchIndex", () => ({ heldSearchIndex: () => null, loadSearchIndex: async () => [] }));
vi.mock("./lib/pageLoads", () => ({ loadsFor: () => [], NEXT_LOADS: [] }));
vi.mock("./lib/dealerApi", async (orig) => ({
  ...(await orig<typeof import("./lib/dealerApi")>()),
  dealerApi: { meEssential: () => api.essential(), meExtra: async () => ({ credit: null, offers: [], stats: { assignedProducts: 3, orderableProducts: 3, totalOrders: 0, openOrders: 0 }, recentOrders: [], featured: [] }) },
}));

import { ApiError } from "./lib/transport";
import { clearPrivateReads } from "../lib/sessionReadCache";
import { DealerShell, useMe } from "./DealerShell";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const Page = () => <p>{useMe().me.stats.assignedProducts} products</p>;
const essential = { dealer: { id: "d1", displayName: "Acme" }, user: { name: "Asha" }, branding: null, terms: null, support: null, cartLines: 0 };
const never = () => new Promise(() => {});

async function open() {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={["/support"]}><Routes><Route element={<DealerShell />}><Route path="support" element={<Page />} /></Route></Routes></MemoryRouter>));
  return { host, close: () => act(async () => root.unmount()) };
}

beforeEach(() => {
  clearPrivateReads();
  auth.userId = "u1";
});

it("opens at once the second time, before the server answers", async () => {
  api.essential.mockResolvedValue(essential);
  await (await open()).close();
  api.essential.mockImplementation(never);
  const { host, close } = await open();
  expect(host.textContent).toContain("Acme");
  expect(host.textContent).toContain("3 products");
  await close();
});

it("never shows one person's account to another", async () => {
  api.essential.mockResolvedValue(essential);
  await (await open()).close();
  auth.userId = "u2";
  api.essential.mockImplementation(never);
  const { host, close } = await open();
  expect(host.textContent).not.toContain("Acme");
  await close();
});

it("a suspended dealer is stopped, and what was remembered is forgotten", async () => {
  api.essential.mockResolvedValue(essential);
  await (await open()).close();
  api.essential.mockRejectedValue(new ApiError("DEALER_INACTIVE", "This account is suspended"));
  const first = await open();
  expect(first.host.textContent).toContain("This account is suspended");
  await first.close();
  api.essential.mockImplementation(never);
  const { host, close } = await open();
  expect(host.textContent).not.toContain("Acme");
  await close();
});
