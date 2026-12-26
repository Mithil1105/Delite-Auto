// @vitest-environment jsdom
// The dealer page's section tabs follow the same order as the setup steps above them:
// Details, Branding, Products & Pricing, Review & Invite.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("./adminDealerApi", () => ({
  adminDealers: {
    openProductCount: async () => ({ count: 2, removals: 1 }),
    get: async () => ({
      dealer: { id: "d1", display_name: "Tester", legal_name: "Tester Ltd", dealer_code: "TES-1", status: "draft", contact_email: "o@t.test", contact_phone: null },
      branding: null, readiness: [], ready: false, users: [],
    }),
  },
}));
let role = "owner";
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ adminRole: role }) }));
vi.mock("../../../dealer/lib/realtime", () => ({ useAdminPendingOrdersRealtime: () => {} }));
vi.mock("./dealerAdminUi", async (orig) => ({ ...(await orig<typeof import("./dealerAdminUi")>()), useAdminBase: () => "/admin" }));

import DealerDetail from "./DealerDetail";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("dealer page tabs", () => {
  it.each(["owner", "support"])("lists the sections in order, with Product requests only for who may approve (%s)", async (as) => {
    role = as;
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(
      <MemoryRouter initialEntries={["/admin/dealers/d1/overview"]}>
        <Routes><Route path="/admin/dealers/:id" element={<DealerDetail />}><Route path="overview" element={<p>overview</p>} /></Route></Routes>
      </MemoryRouter>,
    ));
    const tabs = [...host.querySelectorAll('nav[aria-label="Dealer sections"] a')].map((a) => a.textContent);
    expect(tabs).toEqual(["Overview", "Branding", "Catalogue & Pricing", "Access", "Orders", ...(as === "owner" ? ["Product requests2"] : []), "Activity"]); // 2 = the waiting badge
    const steps = [...host.querySelectorAll('ol[aria-label="Setup progress"] a')].map((a) => (a.textContent ?? "").replace(/^\d/, "")); // drop the step number
    expect(steps).toEqual(["Details", "Branding", "Products & Pricing", "Review & Invite"]);
    await act(async () => root.unmount());
  });
});
