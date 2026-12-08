import { describe, expect, it } from "vitest";
import { describeActivity } from "./activityText";
import type { ActivityLookups, AuditEntry } from "./adminDealerApi";

const lookups: ActivityLookups = { people: { u1: "buyer@dealer.test" }, products: { "317": "Seat Cover" }, orders: { o1: "DA-1001" }, dealers: { d2: "Shah Motors" } };
const entry = (event: string, newValue: unknown = null, oldValue: unknown = null, entityId: string | null = null): AuditEntry => ({ id: 1, at: "2026-12-08T07:30:00Z", actorType: "admin", actorId: "a1", event, entity: null, entityId, oldValue, newValue });

describe("describeActivity", () => {
  it("names products and shows price changes in rupees", () => {
    const text = describeActivity(entry("price.published", [{ variantId: 317, minQty: 1, pricePaise: 1800000, taxBasis: "exclusive" }], [{ variantId: 317, minQty: 1, pricePaise: null }]), lookups);
    expect(text.title).toBe("Prices published to the dealer");
    expect(text.details).toEqual([{ variantId: 317, templateId: undefined, name: "Seat Cover", note: "no price → ₹18,000.00 excluding tax" }]);
  });

  it("lists only the tracking fields that changed, with the order number", () => {
    const text = describeActivity(entry("order.tracking_updated", { carrier: "BlueDart", milestone: null }, { carrier: null, milestone: null }, "o1"), lookups);
    expect(text).toEqual({ title: "Order DA-1001: tracking updated", details: ["Carrier: not set → BlueDart"] });
  });

  it("describes team and catalogue events without ids or JSON", () => {
    expect(describeActivity(entry("team.user_disabled", null, null, "u1"), lookups).details).toEqual(["buyer@dealer.test"]);
    expect(describeActivity(entry("access.assigned", { variantIds: [317, 5] }), lookups).details).toMatchObject([{ name: "Seat Cover" }, { name: "Product #5" }]);
    expect(describeActivity(entry("catalog.copied", { assigned: 1, drafted: 1, withPrices: true }, null, "d2"), lookups).title).toBe("Catalogue copied from Shah Motors");
  });

  it("gives each product its picture id, including the items of a placed order", () => {
    const withPictures: ActivityLookups = { ...lookups, templates: { "317": 90 }, orderItems: { o1: [{ variantId: 8, templateId: 12, name: "Floor Mat", quantity: 50 }] } };
    expect(describeActivity(entry("access.assigned", { variantIds: [317] }), withPictures).details).toEqual([{ variantId: 317, templateId: 90, name: "Seat Cover", note: "" }]);
    expect(describeActivity(entry("order.placed", { totalPaise: 100, lines: 1 }, null, "o1"), withPictures).details).toContainEqual({ variantId: 8, templateId: 12, name: "Floor Mat", note: "Quantity 50" });
  });

  it("still reads sensibly for an event it does not know", () => {
    expect(describeActivity(entry("something.new_thing", { count: 2 })).title).toBe("Something new thing");
  });
});
