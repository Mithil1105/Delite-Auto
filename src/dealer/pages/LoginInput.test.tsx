// @vitest-environment jsdom
// "Sign in with Mobile number" takes only a mobile number; "Email" takes only an email. A wrong kind of value
// (for example an email filled in by the browser) is stopped on screen and never sent.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanMobileInput, emailProblem, mobileProblem } from "../lib/loginInput";

const { signInSpy } = vi.hoisted(() => ({ signInSpy: vi.fn() }));
vi.mock("../DealerAuth", () => ({ useDealerAuth: () => ({ ready: true, signedIn: false, signIn: signInSpy }) }));
vi.mock("../lib/portalBrand", () => ({ usePortalBrand: () => ({ status: "none" }) }));
vi.mock("../../components/auth/useCaptcha", () => ({ useCaptcha: () => ({ token: null, reset: () => undefined }) }));

import { Login } from "./public";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("login input rules", () => {
  it("accepts the usual mobile forms and rejects emails and short numbers", () => {
    for (const ok of ["9876543210", "98765 43210", "09876543210", "+91 98765-43210", "919876543210", "+971 50 123 4567"]) expect(mobileProblem(ok), ok).toBeNull();
    for (const bad of ["", "deliteown@gmail.com", "12345", "5876543210", "+91 12345 67890", "98765abc10"]) expect(mobileProblem(bad), bad).not.toBeNull();
    expect(cleanMobileInput("deliteown@gmail.com")).toBe("");
    expect(cleanMobileInput("+91 (98765) 43210-x")).toBe("+91 (98765) 43210-");
  });
  it("accepts an email and rejects a number or half an address", () => {
    expect(emailProblem("you@business.com")).toBeNull();
    for (const bad of ["", "9876543210", "you@", "you@business", "a b@c.com"]) expect(emailProblem(bad), bad).not.toBeNull();
  });
});

const set = (el: HTMLInputElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const mount = async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><Login /></MemoryRouter>));
  return { host, root };
};
const submit = (host: HTMLElement) => act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

beforeEach(() => {
  signInSpy.mockReset();
  signInSpy.mockResolvedValue({ error: "Invalid email or password" });
  document.body.innerHTML = "";
  localStorage.clear();
  sessionStorage.clear();
});

describe("dealer sign-in form", () => {
  it("mobile choice: an email typed or filled in is stripped, and nothing is sent", async () => {
    const { host, root } = await mount();
    const mobile = host.querySelector<HTMLInputElement>("#mobile")!;
    await set(mobile, "deliteown@gmail.com");
    expect(mobile.value).toBe("");
    await set(host.querySelector<HTMLInputElement>("#password")!, "secret123");
    await submit(host);
    expect(signInSpy).not.toHaveBeenCalled();
    expect(host.querySelector("#login-field-error")?.textContent).toContain("mobile number");
    await act(async () => root.unmount());
  });

  it("mobile choice: a valid number is sent", async () => {
    const { host, root } = await mount();
    await set(host.querySelector<HTMLInputElement>("#mobile")!, "98765 43210");
    await set(host.querySelector<HTMLInputElement>("#password")!, "secret123");
    await submit(host);
    expect(signInSpy).toHaveBeenCalledWith("98765 43210", "secret123", null);
    await act(async () => root.unmount());
  });

  it("email choice: a number is refused, an email is sent, and switching clears the message", async () => {
    const { host, root } = await mount();
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Email")!.click());
    await set(host.querySelector<HTMLInputElement>("#email")!, "9876543210");
    await set(host.querySelector<HTMLInputElement>("#password")!, "secret123");
    await submit(host);
    expect(signInSpy).not.toHaveBeenCalled();
    expect(host.querySelector("#login-field-error")?.textContent).toContain("email");

    await set(host.querySelector<HTMLInputElement>("#email")!, "you@business.com");
    expect(host.querySelector("#login-field-error")).toBeNull(); // typing clears it
    await submit(host);
    expect(signInSpy).toHaveBeenCalledWith("you@business.com", "secret123", null);

    await submit(host); // fine again
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Mobile number")!.click());
    expect(host.querySelector("#login-field-error")).toBeNull();
    await act(async () => root.unmount());
  });
});
