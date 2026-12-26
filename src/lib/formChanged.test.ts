import { expect, it } from "vitest";
import { formChanged } from "./formChanged";

it("ignores empty boxes, spaces and order, and notices real changes", () => {
  expect(formChanged({ a: "", b: "x ", addr: { line1: "" } }, { b: "x", a: null, addr: {} })).toBe(false);
  expect(formChanged(new Set(["b", "a"]), new Set(["a", "b"]))).toBe(false);
  expect(formChanged({ a: "x" }, { a: "y" })).toBe(true);
  expect(formChanged({ a: "" }, { a: "y" })).toBe(true);
  expect(formChanged({ on: false }, { on: true })).toBe(true);
  expect(formChanged(new Set(["a"]), new Set())).toBe(true);
});
