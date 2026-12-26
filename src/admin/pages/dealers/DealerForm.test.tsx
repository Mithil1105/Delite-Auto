// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { site } from "../../../data/site";
import { DealerForm, valuesFromDealer, type DealerFormValues } from "./DealerForm";

vi.mock("../../../hooks/useSiteChromeCms", () => ({ useSiteChromeCms: () => ({ bySectionKey: new Map(), loading: false }) }));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let cleanup = () => {};
afterEach(() => cleanup());

function render() {
  const saved: DealerFormValues[] = [];
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  act(() => root.render(<DealerForm initial={{ ...valuesFromDealer(), displayName: "A", legalName: "A", contactEmail: "a@a.test" }} submitLabel="Save" onSubmit={async (v) => void saved.push(v)} />));
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  const input = (id: string) => el.querySelector<HTMLInputElement>(`#${id}`)!;
  const click = (label: string) => act(() => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!.click());
  const submit = () => act(async () => void el.querySelector("form")!.requestSubmit());
  const type = (id: string, value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(id), value);
      input(id).dispatchEvent(new Event("input", { bubbles: true }));
    });
  return { saved, input, click, submit, type };
}

describe("dealer support contact", () => {
  it("shows the default Delite contact, locked until Edit, and saves it as empty", async () => {
    const f = render();
    expect(f.input("df-sname").value).toBe(site.legalName);
    expect(f.input("df-semail").value).toBe(site.email);
    expect(f.input("df-sphone").value).toBe(`${site.phone} / ${site.phoneAlt}`);
    expect(f.input("df-sname").readOnly).toBe(true);
    f.click("Edit");
    expect(f.input("df-sname").readOnly).toBe(false);
    await f.submit();
    expect(f.saved[0]).toMatchObject({ supportName: "", supportEmail: "", supportPhone: "" });
  });

  it("saves only what was changed, and Use default clears it", async () => {
    const f = render();
    f.click("Edit");
    f.type("df-sname", "Asha");
    await f.submit();
    expect(f.saved[0]).toMatchObject({ supportName: "Asha", supportEmail: "", supportPhone: "" });
    expect(f.input("df-sname").value).toBe("Asha");
    f.click("Use default");
    expect(f.input("df-sname").value).toBe(site.legalName);
  });
});

describe("pointing at a mistake", () => {
  it("does not send the form, focuses the wrong field and explains it there", async () => {
    const f = render();
    f.type("df-phone", "12345");
    await f.submit();
    expect(f.saved).toHaveLength(0);
    expect(document.activeElement).toBe(f.input("df-phone"));
    expect(f.input("df-phone").getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById("df-phone-error")!.textContent).toContain("7 to 15 digits");
    f.type("df-phone", "9123456780");
    expect(document.getElementById("df-phone-error")).toBeNull();
    await f.submit();
    expect(f.saved).toHaveLength(1);
  });
});

describe("each box takes only what its title says", () => {
  it("drops other characters and shows an example", () => {
    const f = render();
    const cases: [string, string, string][] = [
      ["df-phone", "+91 98765-abc43210", "+91 98765-43210"],
      ["df-contact", "Ravi 123 Shah!", "Ravi  Shah"],
      ["df-gstin", "24abcde-1234f1z5", "24ABCDE1234F1Z5"],
      ["df-email", "a b@apex.in", "ab@apex.in"],
      ["billing-address-p", "38a00-09", "380009"],
      ["billing-address-c", "Ahmedabad 12", "Ahmedabad "],
      ["df-credit", "-1e5,000", "15000"],
    ];
    for (const [id, typed, kept] of cases) {
      f.type(id, typed);
      expect([id, f.input(id).value]).toEqual([id, kept]);
      expect(f.input(id).placeholder).toMatch(/^e\.g\. /);
    }
  });
});

describe("dealer portal address", () => {
  it("shows both addresses with the dealer's name and saves the chosen website", async () => {
    const f = render();
    f.type("df-slug", "Gautam-Bhai");
    const choices = [...document.querySelectorAll<HTMLButtonElement>("[role=radio]")];
    expect(choices.map((b) => b.textContent)).toEqual([expect.stringContaining("deliteauto.com/dealer/gautam-bhai"), expect.stringContaining("4nmats.com/dealer/gautam-bhai")]);
    expect(choices.map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    act(() => choices[1].click());
    await f.submit();
    expect(f.saved[0]).toMatchObject({ portalSlug: "gautam-bhai", portalSite: "4nmats" });
  });

  it("points at a name the portal uses itself", async () => {
    const f = render();
    f.type("df-slug", "orders");
    await f.submit();
    expect(f.saved).toHaveLength(0);
    expect(f.input("df-slug").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("the Save button", () => {
  const save = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Save")!;

  it("is off until something really changes, and off again when put back or saved", async () => {
    const f = render();
    expect(save().disabled).toBe(true);
    f.click("Edit"); // only opens the support boxes
    expect(save().disabled).toBe(true);
    f.type("df-contact", "Ravi");
    expect(save().disabled).toBe(false);
    f.type("df-contact", "");
    expect(save().disabled).toBe(true);
    f.type("df-contact", "Ravi");
    await f.submit();
    expect(f.saved).toHaveLength(1);
    expect(save().disabled).toBe(true);
  });
});
