// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { clearFieldProblem, installFieldProblems, showFieldProblem } from "./fieldProblem";

afterEach(() => {
  clearFieldProblem();
  document.body.innerHTML = "";
});

const form = () => {
  document.body.innerHTML = `<form noValidate><label for="a">A</label><input id="a" required minlength="5" aria-describedby="help"/><div class="relative"><input id="b" type="password"/><button type="button">show</button></div><label><input id="c" type="checkbox"/> agree</label></form>`;
  const el = (id: string) => document.getElementById(id) as HTMLInputElement;
  el("a").scrollIntoView = () => {};
  el("b").scrollIntoView = () => {};
  el("c").scrollIntoView = () => {};
  return el;
};

describe("showFieldProblem", () => {
  it("marks the field, shows the message under it, focuses it and clears when it is edited", () => {
    const el = form();
    expect(showFieldProblem("a", "Subject needs at least 5 characters.")).toBe(true);
    expect(el("a").getAttribute("data-problem")).toBe("true");
    expect(el("a").getAttribute("aria-invalid")).toBe("true");
    expect(el("a").getAttribute("aria-describedby")).toBe("help a-problem");
    expect(document.activeElement).toBe(el("a"));
    const note = el("a").nextElementSibling;
    expect(note?.textContent).toBe("Subject needs at least 5 characters.");
    expect(note?.getAttribute("role")).toBe("alert");
    el("a").dispatchEvent(new Event("input", { bubbles: true }));
    expect(el("a").hasAttribute("data-problem")).toBe(false);
    expect(el("a").getAttribute("aria-describedby")).toBe("help");
    expect(document.querySelector(".field-problem-text")).toBeNull();
  });

  it("puts the message under the whole password box and under a tick box's label, and shows one at a time", () => {
    const el = form();
    showFieldProblem("b", "Too short.");
    expect(el("b").parentElement?.nextElementSibling?.textContent).toBe("Too short.");
    showFieldProblem("c", "Please accept the terms.");
    expect(el("b").hasAttribute("data-problem")).toBe(false);
    expect(document.querySelectorAll(".field-problem-text")).toHaveLength(1);
    expect(el("c").closest("label")?.nextElementSibling?.textContent).toBe("Please accept the terms.");
  });

  it("does nothing for a field that is not on the page", () => {
    form();
    expect(showFieldProblem("nope", "x")).toBe(false);
  });
});

describe("installFieldProblems", () => {
  it("shows the browser's own checks the same way, for the first wrong field only", () => {
    const el = form();
    installFieldProblems();
    const first = new Event("invalid", { cancelable: true });
    el("a").dispatchEvent(first);
    el("b").dispatchEvent(new Event("invalid", { cancelable: true }));
    expect(first.defaultPrevented).toBe(true);
    expect(el("a").getAttribute("data-problem")).toBe("true");
    expect(el("b").hasAttribute("data-problem")).toBe(false);
  });
});
