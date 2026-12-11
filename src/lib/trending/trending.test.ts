import { describe, expect, it } from "vitest";
import { chooseTrendingIds } from "./trending";

describe("chooseTrendingIds", () => {
  it("shows the hand-picked list unless the admin chose automatic", () => {
    expect(chooseTrendingIds({ productIds: [1, 2] }, [9])).toEqual([1, 2]);
    expect(chooseTrendingIds({ productIds: [1, 2], mode: "manual" }, null)).toEqual([1, 2]);
    expect(chooseTrendingIds(undefined, null)).toEqual([]);
  });

  it("shows best sellers in automatic mode, waiting for them", () => {
    expect(chooseTrendingIds({ productIds: [1], mode: "auto" }, null)).toBeNull();
    expect(chooseTrendingIds({ productIds: [1], mode: "auto" }, [9, 8])).toEqual([9, 8]);
  });

  it("falls back to the hand-picked list when there are no best sellers", () => {
    expect(chooseTrendingIds({ productIds: [1], mode: "auto" }, [])).toEqual([1]);
  });
});
