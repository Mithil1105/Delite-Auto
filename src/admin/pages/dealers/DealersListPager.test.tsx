// @vitest-environment jsdom
// A paged admin list has previous / next / go-to-page above AND below the table.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { listSpy } = vi.hoisted(() => ({ listSpy: vi.fn() }));
const row = (i: number) => ({ id: `d${i}`, dealerCode: `D-${i}`, displayName: `Dealer ${i}`, legalName: `Dealer ${i} Ltd`, status: "active", logoPath: null, accentColor: null, ownerEmail: `o${i}@t.test`, assignedCount: 1, lastOrderAt: null, lastLoginAt: null, updatedAt: "2026-12-09T00:00:00Z", pendingOrder: null });
vi.mock("./adminDealerApi", () => ({ adminDealers: { list: (...a: unknown[]) => listSpy(...a), bulkSuspend: vi.fn(), setStatus: vi.fn(), securitySummary: async () => ({}) } }));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ adminRole: "owner" }) }));
vi.mock("../../../dealer/lib/realtime", () => ({ useAdminPendingOrdersRealtime: () => undefined }));
vi.mock("./dealerAdminUi", async (orig) => ({ ...(await orig<typeof import("./dealerAdminUi")>()), useAdminBase: () => "/admin" }));

import DealersList from "./DealersList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  listSpy.mockReset();
  listSpy.mockImplementation(async (p: { page?: number }) => ({ rows: [row(p.page ?? 1)], total: 100, page: p.page ?? 1, pageSize: 20 }));
});

describe("dealers list pager", () => {
  it("shows a pager above and below the table, both able to jump to a page", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><DealersList /></MemoryRouter>));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const pagers = host.querySelectorAll('nav[aria-label="Pagination"]');
    expect(pagers).toHaveLength(2);
    expect(host.textContent).toContain("page 1 of 5");

    // The top pager goes to page 4.
    const topInput = pagers[0].querySelector<HTMLInputElement>('[aria-label="Go to page"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(topInput, "4");
      topInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { pagers[0].querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(listSpy).toHaveBeenLastCalledWith(expect.objectContaining({ page: 4 }));

    // The bottom pager's Next goes on to page 5.
    const bottom = host.querySelectorAll('nav[aria-label="Pagination"]')[1];
    await act(async () => { [...bottom.querySelectorAll("button")].find((b) => b.textContent === "Next")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(listSpy).toHaveBeenLastCalledWith(expect.objectContaining({ page: 5 }));
    await act(async () => root.unmount());
  });
});
