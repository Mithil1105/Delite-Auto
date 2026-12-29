// @vitest-environment jsdom
// Dealer orders: pages open from the rows already here, and deleting the only order of a page opens the one before.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const { orders, server } = vi.hoisted(() => ({ orders: vi.fn(), server: { ids: Array.from({ length: 21 }, (_, i) => i + 1) } }));
vi.mock("./adminDealerApi", () => ({ adminDealers: { orders } }));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ adminRole: "owner" }) }));
vi.mock("../../../dealer/lib/realtime", () => ({ useAdminPendingOrdersRealtime: () => undefined }));
vi.mock("../../services/recycleBin", () => ({ deleteToBin: async (_kind: string, id: string) => { server.ids = server.ids.filter((n) => `o${n}` !== id); } }));

import { OrdersPanel } from "./DealerTabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("asks once for every page of a block, and again after a delete", async () => {
  orders.mockImplementation(async ({ page, pageSize }: { page: number; pageSize: number }) => ({
    rows: server.ids.slice((page - 1) * pageSize, page * pageSize).map((n) => ({ id: `o${n}`, orderNumber: `SO-${n}`, dealerId: "d", status: "confirmed", totalPaise: 100, createdAt: "2026-12-09T00:00:00Z" })),
    total: server.ids.length, page, pageSize,
  }));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const click = async (text: string) => { await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!.click()); await settle(); };
  await act(async () => root.render(<MemoryRouter><OrdersPanel dealerId="d" showDealer={false} /></MemoryRouter>));
  await settle();
  await click("Next");
  await click("Next");
  expect(host.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(host.textContent).toContain("SO-21");
  expect(orders).toHaveBeenCalledTimes(1);
  expect(orders).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 100 }));

  await click("Delete");
  expect(orders).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain("20 orders");
  expect(host.querySelectorAll("tbody tr")).toHaveLength(10);
  expect(host.querySelector("tbody")!.textContent).toContain("SO-11");
  await act(async () => root.unmount());
});
