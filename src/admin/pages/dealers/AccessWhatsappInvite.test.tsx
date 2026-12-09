// @vitest-environment jsdom
// The Access tab's Invitation step: "Activate & invite on WhatsApp" creates the owner's login without an
// email, then opens the same WhatsApp preview as a user's "WhatsApp invite" button.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { inviteSpy, draftSpy, detailRef, reloadSpy } = vi.hoisted(() => ({ inviteSpy: vi.fn(), draftSpy: vi.fn(), detailRef: { current: null as unknown }, reloadSpy: vi.fn() }));
vi.mock("./adminDealerApi", () => ({
  adminDealers: {
    invite: (...a: unknown[]) => inviteSpy(...a),
    whatsappAccessLink: (...a: unknown[]) => draftSpy(...a),
  },
  MANUAL_TRACKING_MILESTONES: [], MILESTONE_LABELS: {},
}));
vi.mock("./DealerDetail", () => ({ useDealerDetail: () => ({ detail: detailRef.current, reload: reloadSpy }) }));
vi.mock("./dealerAdminUi", async (orig) => ({ ...(await orig<typeof import("./dealerAdminUi")>()), useAdminBase: () => "/admin" }));

import { DealerAccess } from "./DealerTabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dealer = (over: Record<string, unknown> = {}) => ({ id: "d1", display_name: "Tester", contact_name: "Asha", contact_email: "owner@t.test", contact_phone: "+919876543210", status: "draft", ...over });
const setDetail = (d: Record<string, unknown>, users: unknown[] = [], ready = true) => {
  detailRef.current = { dealer: d, users, ready, readiness: [] };
};
const button = (host: HTMLElement, text: RegExp) => [...host.querySelectorAll("button")].find((b) => text.test(b.textContent ?? ""));
const mount = async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const show = () => root.render(<MemoryRouter><DealerAccess /></MemoryRouter>);
  await act(async () => show());
  return { host, root, rerender: () => act(async () => show()) };
};

beforeEach(() => {
  inviteSpy.mockReset();
  draftSpy.mockReset();
  reloadSpy.mockReset();
  document.body.innerHTML = "";
});

describe("Invitation: WhatsApp", () => {
  it("shows both ways to invite, and the WhatsApp one is off without a mobile number", async () => {
    setDetail(dealer({ contact_phone: null }));
    const { host, root } = await mount();
    expect(button(host, /Activate & send invite/)).toBeTruthy();
    const wa = button(host, /Activate & invite on WhatsApp/) as HTMLButtonElement;
    expect(wa.disabled).toBe(true);
    expect(wa.className).toContain("bg-emerald-700"); // every WhatsApp button is green, also when switched off
    expect(button(host, /Activate & send invite/)!.className).not.toContain("emerald");
    expect(host.textContent).toContain("add the dealer's mobile number");
    await act(async () => root.unmount());
  });

  it("creates the login with no email, then opens the WhatsApp preview for it", async () => {
    setDetail(dealer());
    inviteSpy.mockResolvedValue({ dealer: dealer({ status: "invited" }), existingAccount: false, userId: "u1" });
    const { host, root, rerender } = await mount();
    const wa = button(host, /Activate & invite on WhatsApp/) as HTMLButtonElement;
    expect(wa.disabled).toBe(false);
    await act(async () => wa.click());
    expect(inviteSpy).toHaveBeenCalledWith("d1", "whatsapp");
    expect(reloadSpy).toHaveBeenCalled();

    // The reload brings the new owner login into the list; the preview opens for it.
    setDetail(dealer({ status: "invited" }), [{ id: "u1", email: "owner@t.test", phone: "+919876543210", role: "owner", status: "invited", name: null, invitedAt: "2026-12-09", lastLoginAt: null }]);
    await rerender();
    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe("WhatsApp invitation preview");
    expect(dialog?.textContent).toContain("9876543210");
    expect(button(host, /Open WhatsApp draft/)!.className).toContain("bg-emerald-700");
    expect(button(host, /^\s*WhatsApp\s*$/)!.className).toContain("bg-emerald-700"); // the user's card button

    draftSpy.mockResolvedValue({ sent: false, phone: "+919876543210", purpose: "invite", message: "Hello Asha" });
    const open = vi.spyOn(window, "open").mockReturnValue({ location: { replace: vi.fn() }, close: vi.fn() } as unknown as Window);
    await act(async () => button(host, /Open WhatsApp draft/)!.click());
    expect(draftSpy).toHaveBeenCalledWith("d1", "u1", "invite");
    expect(open).toHaveBeenCalled();
    open.mockRestore();
    await act(async () => root.unmount());
  });

  it("shows the server's reason when it refuses, and opens nothing", async () => {
    setDetail(dealer());
    const { ApiError } = await import("../../../dealer/lib/transport");
    inviteSpy.mockRejectedValue(new ApiError("CONFLICT", "That email already has an account, so a WhatsApp link can't be prepared for it."));
    const { host, root } = await mount();
    await act(async () => button(host, /Activate & invite on WhatsApp/)!.click());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("already has an account");
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => root.unmount());
  });

  it("an invited dealer can send the WhatsApp invite again", async () => {
    setDetail(dealer({ status: "invited" }), [{ id: "u1", email: "owner@t.test", phone: "+919876543210", role: "owner", status: "invited", name: null, invitedAt: "2026-12-09", lastLoginAt: null }]);
    inviteSpy.mockResolvedValue({ dealer: dealer({ status: "invited" }), existingAccount: false, userId: "u1" });
    const { host, root, rerender } = await mount();
    await act(async () => button(host, /^\s*WhatsApp\s*$/)!.click());
    await rerender();
    expect(host.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("WhatsApp invitation preview");
    await act(async () => root.unmount());
  });
});

describe("Invitation text", () => {
  it("is short, with View more / View less for the rest", async () => {
    setDetail(dealer());
    const { host, root } = await mount();
    expect(host.textContent).not.toContain("Passwords are never shown");
    await act(async () => button(host, /View more/)!.click());
    expect(host.textContent).toContain("Passwords are never shown");
    await act(async () => button(host, /View less/)!.click());
    expect(host.textContent).not.toContain("Passwords are never shown");
    await act(async () => root.unmount());
  });
});

describe("Users text", () => {
  it("keeps the notes short, with View more for the rest", async () => {
    setDetail(dealer());
    const { host, root } = await mount();
    expect(host.textContent).toContain("No sign-in user yet.");
    expect(host.textContent).not.toContain("One is created when you send the invite");
    expect(host.textContent).not.toContain("ends their sessions");
    const more = [...host.querySelectorAll("button")].filter((b) => b.textContent === "View more");
    expect(more.length).toBe(3); // invitation, no users yet, footer note
    for (const b of more) await act(async () => b.click());
    expect(host.textContent).toContain("One is created when you send the invite");
    expect(host.textContent).toContain("ends their sessions");
    await act(async () => root.unmount());
  });
});
