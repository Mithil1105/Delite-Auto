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

import { dataChanged } from "../../../dealer/lib/transport";
import DealersList from "./DealersList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Answers like the server: the rows of the block asked for. */
const server = (total: () => number) => async ({ page = 1, pageSize }: { page?: number; pageSize: number }) => ({
  rows: Array.from({ length: total() }, (_, i) => row(i + 1)).slice((page - 1) * pageSize, page * pageSize), total: total(), page, pageSize,
});
const names = (host: HTMLElement) => [...host.querySelectorAll("tbody tr .font-semibold")].map((el) => el.textContent).filter((t) => t?.startsWith("Dealer "));
/** The page's own requests, without the ones that get other status filters ready. */
const pageRequests = () => listSpy.mock.calls.filter(([p]) => !p.status);

beforeEach(() => {
  listSpy.mockReset();
  listSpy.mockImplementation(server(() => 200));
});

describe("dealers list pager", () => {
  it("shows a pager above and below the table, both able to jump to a page", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><DealersList /></MemoryRouter>));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const pagers = host.querySelectorAll('nav[aria-label="Pagination"]');
    expect(pagers).toHaveLength(2);
    expect(host.textContent).toContain("page 1 of 20");

    // The top pager goes to page 11, the first of the second block.
    const topInput = pagers[0].querySelector<HTMLInputElement>('[aria-label="Go to page"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(topInput, "11");
      topInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { pagers[0].querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(pageRequests().at(-1)![0]).toMatchObject({ page: 2, pageSize: 100 });
    expect(names(host)[0]).toBe("Dealer 101");

    // The bottom pager's Next goes on to page 12.
    const bottom = host.querySelectorAll('nav[aria-label="Pagination"]')[1];
    await act(async () => { [...bottom.querySelectorAll("button")].find((b) => b.textContent === "Next")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(host.textContent).toContain("page 12 of 20");
    expect(names(host)[0]).toBe("Dealer 111");
    await act(async () => root.unmount());
  });

  it("opens the next page at once: no second request and nothing faded", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><DealersList /></MemoryRouter>));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(names(host)).toEqual(Array.from({ length: 10 }, (_, i) => `Dealer ${i + 1}`));
    expect(pageRequests()).toHaveLength(1);
    listSpy.mockImplementation(() => new Promise(() => {})); // the server stops answering
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Next")!.click());
    expect(names(host)).toEqual(Array.from({ length: 10 }, (_, i) => `Dealer ${i + 11}`));
    expect(host.textContent).toContain("page 2 of 20");
    expect(host.querySelector('[aria-busy="true"]')).toBeNull();
    expect(host.querySelector(".opacity-50")).toBeNull();
    expect(pageRequests()).toHaveLength(1);
    await act(async () => root.unmount());
  });

  it("shows 10 at a time, and opens the last page when fewer pages are left", async () => {
    let total = 21;
    listSpy.mockImplementation(server(() => total));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await act(async () => root.render(<MemoryRouter><DealersList /></MemoryRouter>));
    await settle();
    expect(host.querySelectorAll("tbody tr")).toHaveLength(10);
    const next = () => act(async () => { [...host.querySelectorAll("button")].find((b) => b.textContent === "Next")!.click(); });
    await next();
    await settle();
    await next();
    await settle();
    expect(host.textContent).toContain("page 3 of 3");

    // The only dealer on page 3 goes away.
    total = 20;
    await act(async () => dataChanged());
    await settle();
    expect(host.textContent).toContain("page 2 of 2");
    expect(host.querySelectorAll("tbody tr")).toHaveLength(10);
    await act(async () => root.unmount());
  });
});
