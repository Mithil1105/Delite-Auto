// @vitest-environment jsdom
// My catalogue: company and category are dropdowns, and the top bar is the only search.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api } = vi.hoisted(() => ({ api: { catalog: vi.fn(), categories: vi.fn() } }));
vi.mock("../lib/dealerApi", async (orig) => ({ ...(await orig<typeof import("../lib/dealerApi")>()), dealerApi: api }));
vi.mock("../cart/cartActions", () => ({ useDealerCart: () => null, quickAddQuantity: () => 1 }));

import { Catalog } from "./Catalog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let search = "";
const Where = () => { search = useLocation().search; return null; };

beforeEach(() => {
  document.body.innerHTML = "";
  api.catalog.mockReset();
  api.categories.mockReset();
  api.catalog.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0, totalPages: 1 });
  api.categories.mockResolvedValue({ categories: [{ id: 5, name: "WURTH", count: 40, company: true }, { id: 9, name: "CAR", count: 164, company: false }] });
});

describe("dealer catalogue filters", () => {
  it("uses dropdowns for company and category, and has no search box of its own", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><Catalog /><Where /></MemoryRouter>));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(host.querySelector('input[type="text"], input:not([type]), [role="search"]')).toBeNull();
    const selects = host.querySelectorAll("select");
    expect(selects).toHaveLength(2);
    expect(selects[0].textContent).toContain("WURTH (40)");
    await act(async () => {
      selects[0].value = "5";
      selects[0].dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(search).toContain("company=5");
    await act(async () => root.unmount());
  });
});
