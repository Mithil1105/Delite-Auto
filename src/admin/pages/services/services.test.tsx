// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Service } from "../../../services/services/serviceService";

const api = vi.hoisted(() => ({ listAllServices: vi.fn(), getService: vi.fn(), saveService: vi.fn(), setServiceVisible: vi.fn(), listEnquiries: vi.fn(), setEnquiryStatus: vi.fn(), listServices: vi.fn(), sendEnquiry: vi.fn(), getServiceWhatsApp: vi.fn(), saveServiceWhatsApp: vi.fn() }));
const deleteToBin = vi.hoisted(() => vi.fn());
vi.mock("../../../services/services/serviceService", () => api);
vi.mock("../../services/recycleBin", () => ({ deleteToBin }));
vi.mock("../../../services/cms/publishSignal", () => ({ useCmsRevision: () => 0 }));
vi.mock("../../hooks/useActivityLog", () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, adminRole: "owner" }) }));
vi.mock("../../components/AdminMediaPicker", () => ({ AdminMediaPicker: () => null }));
vi.mock("../../../components/home/TrustBadgesRow", () => ({ TrustBadgesRow: () => null }));

import { LanguageProvider } from "../../../i18n/LanguageContext";
import ServiceDetail from "../../../pages/ServiceDetail";
import ServiceEditor, { readServiceForm } from "./ServiceEditor";
import ServiceEnquiries from "./ServiceEnquiries";
import ServicesList from "./ServicesList";

const ppf: Service = { id: "s1", slug: "ppf", name: "PPF", category: "Detailing", price: 1500, priceFrom: true, description: "Film", images: [], details: [{ label: "Time", value: "3 hours" }], optionsLabel: "Car type", options: ["Sedan", "SUV"], visible: true };
const form = { name: "PPF", category: "", price: "", priceFrom: false, description: "", images: [], details: [], optionsLabel: "", options: "", visible: true };

let host: HTMLDivElement;
let root: Root;
const show = async (path: string) => {
  await act(async () =>
    root.render(
      <LanguageProvider><MemoryRouter initialEntries={[path]}><Routes>
        <Route path="/admin/services" element={<ServicesList />} />
        <Route path="/admin/services/:id" element={<ServiceEditor />} />
        <Route path="/admin/service-enquiries" element={<ServiceEnquiries />} />
        <Route path="/service/:slug" element={<ServiceDetail />} />
      </Routes></MemoryRouter></LanguageProvider>,
    ),
  );
};
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text)!;
const click = (text: string) => act(async () => button(text).click());
const type = (id: string, value: string) =>
  act(async () => {
    const el = document.getElementById(id) as HTMLInputElement;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  Object.values(api).forEach((f) => f.mockReset());
  api.listAllServices.mockResolvedValue([ppf]);
  api.listServices.mockResolvedValue([ppf]);
  api.getService.mockResolvedValue(null);
  api.getServiceWhatsApp.mockResolvedValue("+919876543210");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("service form", () => {
  it("reads price, choices and details", () => {
    const read = readServiceForm({ ...form, price: "1,500", options: "Sedan\n\nSUV\nSedan", details: [{ label: "Time", value: "3 h" }, { label: "", value: "" }] });
    expect(read).toMatchObject({ input: { price: 1500, options: ["Sedan", "SUV"], details: [{ label: "Time", value: "3 h" }], category: null } });
  });
  it.each([[{ name: " " }, "service-name"], [{ price: "0" }, "service-price"], [{ price: "1.2.3" }, "service-price"], [{ details: [{ label: "Time", value: "" }] }, "service-detail-0-value"]])("points at the wrong field for %o", (change, field) => {
    expect(readServiceForm({ ...form, ...change })).toMatchObject({ field });
  });
  it("saves a new service and stops being unsaved", async () => {
    api.saveService.mockResolvedValue({ ...ppf, name: "Wash", price: null, priceFrom: false });
    await show("/admin/services/new");
    expect((button("Save service") as HTMLButtonElement).disabled).toBe(true);
    await type("service-name", "Wash");
    await click("Save service");
    expect(api.saveService).toHaveBeenCalledWith(expect.objectContaining({ name: "Wash", price: null, visible: true }), null, "u1");
    expect((button("Save changes") as HTMLButtonElement).disabled).toBe(true);
    expect(document.body.textContent).toContain("It is on the website");
  });
});

describe("services list", () => {
  it("hides with one click, and puts the row back when refused", async () => {
    await show("/admin/services");
    api.setServiceVisible.mockRejectedValueOnce(new Error("No"));
    await click("Hide PPF");
    expect(host.textContent).toContain("On website");
    api.setServiceVisible.mockResolvedValueOnce(undefined);
    await click("Hide PPF");
    expect(api.setServiceVisible).toHaveBeenLastCalledWith("s1", false);
    expect(host.textContent).toContain("Hidden");
  });
  it("deletes to the Recycle bin with its enquiries", async () => {
    deleteToBin.mockResolvedValue(undefined);
    await show("/admin/services");
    api.listAllServices.mockResolvedValue([]);
    await click("Delete PPF");
    expect(deleteToBin).toHaveBeenCalledWith("service", "s1");
    expect(host.textContent).toContain("No services yet");
    expect(document.body.textContent).toContain("PPF deleted. It is in the Recycle bin with its enquiries");
    expect(document.querySelector('a[href="/admin/recycle-bin?section=service"]')).not.toBeNull();
  });
});

describe("WhatsApp number", () => {
  it("shows the number, refuses a wrong one and saves a right one", async () => {
    api.saveServiceWhatsApp.mockResolvedValue(undefined);
    await show("/admin/services");
    await click("WhatsApp number: +91 98765 43210");
    expect((button("Save number") as HTMLButtonElement).disabled).toBe(true);
    await type("service-whatsapp", "123");
    await click("Save number");
    expect(api.saveServiceWhatsApp).not.toHaveBeenCalled();
    await type("service-whatsapp", "85110 90909");
    await click("Save number");
    expect(api.saveServiceWhatsApp).toHaveBeenCalledWith("+918511090909");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(button("WhatsApp number: +91 85110 90909")).toBeDefined();
  });
  it("uses +91 85110 90909 when the saved number can't be read", async () => {
    api.getServiceWhatsApp.mockRejectedValue(new Error("offline"));
    await show("/service/ppf");
    expect(host.querySelector('a[href^="https://wa.me/918511090909?"]')).not.toBeNull();
  });
});

describe("service page", () => {
  it("has no cart buttons, needs a choice, and sends the enquiry", async () => {
    api.sendEnquiry.mockResolvedValue(null);
    await show("/service/ppf");
    expect(host.textContent).not.toMatch(/Add to Cart|Buy Now/);
    await click("Send enquiry");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await type("service-option", "SUV");
    await click("Send enquiry");
    await type("enquiry-name", "Asha");
    await type("enquiry-phone", "123");
    const send = () => act(async () => document.querySelector<HTMLButtonElement>("[role=dialog] [type=submit]")!.click());
    await send();
    expect(api.sendEnquiry).not.toHaveBeenCalled();
    await type("enquiry-phone", "9876543210");
    await send();
    expect(api.sendEnquiry).toHaveBeenCalledWith(expect.objectContaining({ serviceId: "s1", option: "SUV", name: "Asha", phone: "9876543210" }));
    expect(document.body.textContent).toContain("Enquiry sent");
  });
  it("opens WhatsApp to the number set in admin with this service in the message", async () => {
    await show("/service/ppf");
    const link = () => host.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/919876543210?text="]')!;
    const press = async () => {
      const e = new MouseEvent("click", { bubbles: true, cancelable: true });
      const stop = (x: Event) => ((e as MouseEvent & { let: boolean }).let = !x.defaultPrevented, x.preventDefault());
      window.addEventListener("click", stop, { once: true });
      await act(async () => void link().dispatchEvent(e));
      return (e as MouseEvent & { let: boolean }).let;
    };
    expect(await press()).toBe(false); // a choice is needed first
    await type("service-option", "SUV");
    expect(await press()).toBe(true);
    const text = new URL(link().href).searchParams.get("text")!;
    expect(text).toContain("Service: PPF\nOption: SUV\nPrice: From ₹1,500\nLink: ");
    expect(text).toContain("/service/ppf");
  });
  it("says so when the service is gone", async () => {
    await show("/service/old");
    expect(host.textContent).toContain("no longer available");
  });
});

describe("enquiries", () => {
  it("opens one and takes it off the New list when it is done", async () => {
    api.listEnquiries.mockResolvedValueOnce({ rows: [{ id: "e1", service_name: "PPF", option: "SUV", name: "Asha", phone: "+919876543210", email: null, vehicle: null, message: "Hi", status: "new", created_at: "2026-12-31T06:00:00Z" }], total: 1 }).mockResolvedValue({ rows: [], total: 0 });
    api.setEnquiryStatus.mockResolvedValue(undefined);
    await show("/admin/service-enquiries");
    await click("View enquiry from Asha");
    expect(document.querySelector('a[href^="https://wa.me/919876543210"]')).not.toBeNull();
    await click("Mark as done");
    expect(api.setEnquiryStatus).toHaveBeenCalledWith("e1", "resolved");
    expect(host.textContent).toContain("No enquiries under New");
  });
});
