import { describe, expect, it } from "vitest";
import { moqProblem } from "./MoqField";

describe("moqProblem", () => {
  it("accepts whole numbers from 1 to 1,00,000", () => {
    expect(moqProblem("1")).toBeNull();
    expect(moqProblem("100000")).toBeNull();
  });
  it("refuses empty, zero, decimal and over-limit values", () => {
    for (const bad of ["", "0", "1.5", "100001", "abc"]) expect(moqProblem(bad)).toContain("MOQ must be");
  });
});
