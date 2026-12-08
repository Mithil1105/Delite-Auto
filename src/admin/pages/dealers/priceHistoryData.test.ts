import { describe, expect, it } from "vitest";
import { historyRows, priceTicks, trendPoints, type HistoryRule } from "./priceHistoryData";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
const rule = (id: string, pricePaise: number, status: string, start: number | null, end: number | null = null, minQty = 1): HistoryRule => ({ id, minQty, status, pricePaise, taxBasis: "exclusive", startsAt: start === null ? null : at(start), endsAt: end === null ? null : at(end), note: null, createdAt: at(start ?? 9) });
const NOW = Date.parse(at(10));

describe("price history", () => {
  const rules = [
    rule("old", 2000000, "expired", 1, 5),
    rule("now", 1800000, "active", 5),
    rule("bulk", 1700000, "active", 5, null, 10),
    rule("draft", 1900000, "draft", null),
  ];

  it("says what each record is and how much it changed", () => {
    const rows = historyRows(rules, NOW).map((r) => [r.rule.id, r.state, r.changePaise]);
    expect(rows).toEqual([["draft", "draft", 100000], ["now", "current", -200000], ["bulk", "current", null], ["old", "replaced", null]]);
  });

  it("marks a future price as starting later and a lapsed deal as ended", () => {
    const rows = historyRows([rule("deal", 100, "active", 1, 3), rule("next", 200, "active", 20)], NOW);
    expect(rows.map((r) => r.state)).toEqual(["scheduled", "replaced"]);
    expect(historyRows([rule("deal", 100, "active", 1, 3)], NOW)[0].state).toBe("ended");
  });

  it("draws the standard price up to now, without drafts or volume prices", () => {
    expect(trendPoints(rules, NOW).map((p) => p.price)).toEqual([20000, 20000, 18000, 18000]);
    expect(trendPoints(rules, NOW).at(-1)!.t).toBe(NOW);
  });

  it("puts round amounts on the axis", () => {
    expect(priceTicks([19500, 18500, 19000, 18000])).toEqual([17000, 18000, 19000, 20000, 21000]);
    expect(priceTicks([18000])).toEqual([17000, 17500, 18000, 18500, 19000]);
  });

  it("breaks the line where there was no price", () => {
    expect(trendPoints([rule("a", 100, "expired", 1, 3), rule("b", 200, "active", 6)], NOW).map((p) => p.price)).toEqual([1, 1, null, 2, 2]);
  });
});
