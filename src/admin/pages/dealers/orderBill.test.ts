import { describe, expect, it } from "vitest";
import { buildBillHtml, canMakeBill } from "./orderBill";
import type { AdminOrderRow } from "./adminDealerApi";
import type { OrderItem } from "../../../dealer/lib/dealerApi";

const order = {
  id: "o1", orderNumber: "DO-1001", status: "confirmed", odooOrderName: "S00042", totalPaise: 118000, subtotalPaise: 100000, taxPaise: 18000,
  poReference: "PO-7", createdAt: "2026-12-20T10:00:00Z", dealerId: "d1", dealerName: "Acme", dealerCode: "A1", lastSyncError: null, retryCount: 0,
  syncPending: false, shippingAddress: { name: "Ravi", phone: "99999", line1: "1 Road", city: "Surat", state: "GJ", pincode: "395001" }, notes: null, rejectionReason: null, tracking: null,
} as unknown as AdminOrderRow;
const items = [{ variantId: 1, name: "Mat <b>Set</b>", sku: "M-1", quantity: 2, unitPricePaise: 50000, totalPaise: 100000, taxBasis: "exclusive" }] as unknown as OrderItem[];
const dealer = { legal_name: "Acme Pvt Ltd", gstin: "24ABCDE1234F1Z5", billing_address: { line1: "9 Billing St", city: "Surat" }, payment_terms: "Net 30" } as never;

describe("buildBillHtml", () => {
  it("shows the dealer, items and totals", () => {
    const html = buildBillHtml({ order, items, dealer });
    expect(html).toContain("Bill DO-1001");
    expect(html).toContain("Acme Pvt Ltd");
    expect(html).toContain("GSTIN 24ABCDE1234F1Z5");
    expect(html).toContain("9 Billing St, Surat");
    expect(html).toContain("₹1,180.00");
    expect(html).toContain("Net 30");
    expect(html).toContain("PO-7");
  });
  it("escapes product text", () => {
    const html = buildBillHtml({ order, items, dealer });
    expect(html).toContain("Mat &lt;b&gt;Set&lt;/b&gt;");
    expect(html).not.toContain("<b>Set</b>");
  });
});

describe("canMakeBill", () => {
  it("only after the order is accepted", () => {
    expect(canMakeBill("confirmed")).toBe(true);
    expect(canMakeBill("completed")).toBe(true);
    expect(canMakeBill("quotation")).toBe(false);
    expect(canMakeBill("cancelled")).toBe(false);
  });
});
