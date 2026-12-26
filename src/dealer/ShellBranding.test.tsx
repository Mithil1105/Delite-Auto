// @vitest-environment jsdom
// Where the Delite Auto logo shows is set by an admin per dealer (footer / header / none); dealers have no Appearance control.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const brandRef = vi.hoisted(() => ({ mark: undefined as string | undefined }));
const auth = vi.hoisted(() => ({ ready: true, signedIn: true, signOut: () => undefined, email: "a@b.test", mustChangePassword: false }));
vi.mock("./DealerAuth", () => ({ useDealerAuth: () => auth }));
vi.mock("./lib/dealerApi", async (orig) => ({
  ...(await orig<typeof import("./lib/dealerApi")>()),
  dealerApi: {
    meEssential: async () => ({ dealer: { id: "d1", displayName: "Acme" }, user: { name: "Asha", orderSoundsEnabled: true }, branding: brandRef.mark ? { logoPath: null, coverPath: null, accentColor: "#10148F", tagline: null, welcomeText: null, deliteMark: brandRef.mark } : null, terms: null, support: null, cartLines: 0 }),
    searchIndex: async () => ({ items: [] }),
    meExtra: async () => ({ credit: null, offers: [], stats: { assignedProducts: 0, orderableProducts: 0, totalOrders: 0, openOrders: 0 }, recentOrders: [], featured: [] }),
  },
}));
vi.mock("./lib/realtime", () => ({ useDealerPortalRealtime: () => undefined, useDealerOrderRealtime: () => ({ reconnecting: false }) }));
vi.mock("./NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("../components/cart/CartButton", () => ({ CartButton: () => null }));
vi.mock("./cart/DealerCartProvider", () => ({ DealerCartProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import { DealerShell } from "./DealerShell";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => { brandRef.mark = undefined; document.body.innerHTML = ""; });

const mount = async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><DealerShell /></MemoryRouter>));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  return { host, root };
};
const footer = (h: HTMLElement) => h.querySelector('[data-testid="delite-branding"]');
const header = (h: HTMLElement) => h.querySelector('[data-testid="delite-header-branding"]');

describe("Delite Auto logo placement (admin's choice)", () => {
  it("defaults to the bottom of the side menu and the dealer has no Appearance control", async () => {
    const a = await mount();
    expect(footer(a.host)).not.toBeNull();
    expect(header(a.host)).toBeNull();
    expect(a.host.textContent).not.toContain("Appearance");
    await act(async () => a.root.unmount());
  });

  it("header: logo beside the notifications only", async () => {
    brandRef.mark = "header";
    const a = await mount();
    expect(header(a.host)).not.toBeNull();
    expect(footer(a.host)).toBeNull();
    await act(async () => a.root.unmount());
  });

  it("none: no Delite Auto logo anywhere", async () => {
    brandRef.mark = "none";
    const a = await mount();
    expect(header(a.host)).toBeNull();
    expect(footer(a.host)).toBeNull();
    await act(async () => a.root.unmount());
  });
});
