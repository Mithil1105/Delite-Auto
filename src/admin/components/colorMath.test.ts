import { describe, expect, it } from "vitest";
import { hexToRgb, hsvToRgb, rgbToHex, rgbToHsv } from "./colorMath";

describe("colour conversions", () => {
  it("round-trips hex through HSV", () => {
    for (const hex of ["#000000", "#FFFFFF", "#10148F", "#0A7F5A", "#B42318", "#C2410C", "#808080"]) expect(rgbToHex(hsvToRgb(rgbToHsv(hexToRgb(hex))))).toBe(hex);
  });

  it("places primary colours on the wheel", () => {
    expect(rgbToHex(hsvToRgb({ h: 0, s: 100, v: 100 }))).toBe("#FF0000");
    expect(rgbToHex(hsvToRgb({ h: 120, s: 100, v: 100 }))).toBe("#00FF00");
    expect(rgbToHex(hsvToRgb({ h: 360, s: 100, v: 100 }))).toBe("#FF0000");
  });
});
