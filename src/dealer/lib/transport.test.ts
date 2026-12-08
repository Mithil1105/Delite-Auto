import { describe, expect, it } from "vitest";
import { functionPath } from "./transport";

describe("functionPath", () => {
  it("runs database-only actions next to the database", () => {
    expect(functionPath("admin-dealers", "dealers.get", {})).toBe("admin-dealers?forceFunctionRegion=ap-northeast-1");
    expect(functionPath("dealer-portal", "public.mobileSignIn", {})).toBe("dealer-portal?forceFunctionRegion=ap-northeast-1");
    expect(functionPath("admin-dealers", "catalog.get", { live: false })).toBe("admin-dealers?forceFunctionRegion=ap-northeast-1");
    expect(functionPath("dealer-portal", "orders.get", { id: "x", live: false })).toBe("dealer-portal?forceFunctionRegion=ap-northeast-1");
  });

  it("leaves Odoo-backed actions in the default region", () => {
    expect(functionPath("admin-dealers", "catalog.get", {})).toBe("admin-dealers");
    expect(functionPath("dealer-portal", "catalog.list", {})).toBe("dealer-portal");
    expect(functionPath("dealer-portal", "orders.place", {})).toBe("dealer-portal");
  });
});
