import { describe, expect, it } from "vitest";
import { blockFor } from "./usePaging";

const rows = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("blockFor", () => {
  it("keeps pages 1 to 10 in the first block of 100 and starts the second at page 11", () => {
    expect([1, 10, 11, 20, 21].map((page) => blockFor(page).block)).toEqual([1, 1, 2, 2, 3]);
    expect(blockFor(2).rowsOnPage(rows(1, 100))).toEqual(rows(11, 20));
    expect(blockFor(11).rowsOnPage(rows(101, 200))).toEqual(rows(101, 110));
  });

  it("follows other page and block sizes, and a short last page", () => {
    expect(blockFor(5, 12, 48).block).toBe(2);
    expect(blockFor(4, 12, 48).rowsOnPage(rows(1, 40))).toEqual(rows(37, 40));
  });

  it("shows the last page there is while a longer block is on its way", () => {
    expect(blockFor(10).rowsOnPage(rows(101, 115))).toEqual(rows(111, 115));
    expect(blockFor(3).rowsOnPage([])).toEqual([]);
  });
});
