import { describe, expect, it } from "vitest";
import { searchProducts, smallPhoto } from "./productSearch";

const list = [
  { name: "Activa Seat Cover", skus: ["AC-1"] },
  { name: "Universal Mat Black", skus: [] },
  { name: "Mat Set of 5", skus: ["MT-55"] },
  { name: "Format Horn", skus: [] },
];
const names = (q: string, limit = 6) => searchProducts(list, q, limit).items.map((p) => p.name);

describe("searchProducts", () => {
  it("puts names that start with the typed text first, then words that start with it", () => {
    expect(names("mat")).toEqual(["Mat Set of 5", "Universal Mat Black", "Format Horn"]);
  });
  it("finds every typed word in any order and any case, and SKUs", () => {
    expect(names("COVER seat")).toEqual(["Activa Seat Cover"]);
    expect(names("mt-55")).toEqual(["Mat Set of 5"]);
    expect(names("mat cover")).toEqual([]);
  });
  it("counts everything found, not only what is shown", () => {
    expect(searchProducts(list, "mat", 1)).toMatchObject({ items: [{ name: "Mat Set of 5" }], total: 3 });
  });
});

it("asks for the small photo", () => {
  expect(smallPhoto("https://x/functions/v1/catalog-media?model=product.template&id=1&field=image_1024&v=2")).toBe("https://x/storage/v1/object/public/product-media/product.template/1/image_128/2");
  expect(smallPhoto(null)).toBeNull();
});
