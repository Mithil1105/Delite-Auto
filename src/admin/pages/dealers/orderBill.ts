import { site } from "../../../data/site";
import type { Address, OrderItem } from "../../../dealer/lib/dealerApi";
import type { AdminOrderRow, DealerRecord } from "./adminDealerApi";

/**
 * The bill for a dealer order. Only admin can make it: the dealer portal has no bill or print page.
 * It is built as a plain HTML page that opens in its own window, so "Print / Save as PDF" prints
 * the bill and nothing else from the admin screen. Every value shown is the price snapshot taken
 * when the order was placed.
 */

const esc = (v: unknown): string =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const inr = (paise: number): string =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const when = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

const oneLine = (a: Partial<Address> | null | undefined): string =>
  [a?.line1, a?.line2, a?.city, a?.state, a?.pincode].filter(Boolean).join(", ");

export interface BillInput {
  order: AdminOrderRow;
  items: OrderItem[];
  dealer: Pick<DealerRecord, "legal_name" | "gstin" | "billing_address" | "payment_terms">;
}

export function buildBillHtml({ order, items, dealer }: BillInput): string {
  const ship = order.shippingAddress;
  const rows = items
    .map(
      (i) => `<tr>
        <td>${esc(i.name)}${i.sku ? `<div class="muted">SKU ${esc(i.sku)}</div>` : ""}</td>
        <td class="r">${esc(i.quantity)}</td>
        <td class="r">${inr(i.unitPricePaise)} <span class="muted">${i.taxBasis === "inclusive" ? "incl." : "excl."}</span></td>
        <td class="r">${inr(i.totalPaise)}</td>
      </tr>`,
    )
    .join("");
  const shipTo = [ship?.name, ship?.phone].filter(Boolean).join(" · ");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Bill ${esc(order.orderNumber)}</title>
<style>
  *{box-sizing:border-box} body{font:13px/1.45 system-ui,Segoe UI,Arial,sans-serif;color:#111;margin:0;padding:32px;max-width:820px}
  header{display:flex;justify-content:space-between;gap:24px;border-bottom:1px solid #ddd;padding-bottom:16px;margin-bottom:18px}
  h1{font-size:20px;margin:0;text-transform:uppercase;letter-spacing:.02em} h2{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin:0 0 4px;font-weight:600}
  .muted{color:#666;font-size:11.5px} .r{text-align:right} .grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:20px}
  table{width:100%;border-collapse:collapse;margin-bottom:16px} th{font-size:11px;text-transform:uppercase;color:#666;text-align:left;border-bottom:1px solid #ddd;padding:6px 0}
  th.r{text-align:right} td{padding:8px 0;border-bottom:1px solid #eee;vertical-align:top}
  dl{margin:0 0 0 auto;width:260px} dl div{display:flex;justify-content:space-between;padding:2px 0} dt{color:#666} dd{margin:0}
  .total{border-top:1px solid #ddd;margin-top:6px;padding-top:8px;font-size:15px;font-weight:600} .total dt{color:#111}
  footer{margin-top:28px;padding-top:12px;border-top:1px solid #ddd}
  .bar{margin-bottom:18px} .bar button{font:inherit;padding:8px 16px;border:0;border-radius:6px;background:#10148F;color:#fff;cursor:pointer}
  @media print{.bar{display:none} body{padding:0}}
</style></head><body>
<div class="bar"><button onclick="window.print()">Print / Save as PDF</button></div>
<header>
  <div><h1>Delite Auto</h1><div class="muted">${esc(site.address)}</div><div class="muted">${esc(site.email)} · ${esc(site.phone)}</div></div>
  <div class="r"><h1>Bill ${esc(order.orderNumber)}</h1><div class="muted">Date ${esc(when(order.createdAt))}</div>${order.odooOrderName ? `<div class="muted">Odoo ref ${esc(order.odooOrderName)}</div>` : ""}</div>
</header>
<div class="grid">
  <section><h2>Billed to</h2><strong>${esc(dealer.legal_name)}</strong>${dealer.gstin ? `<div>GSTIN ${esc(dealer.gstin)}</div>` : ""}<div>${esc(oneLine(dealer.billing_address) || "—")}</div></section>
  <section><h2>Deliver to</h2><strong>${esc(shipTo)}</strong><div>${esc(oneLine(ship) || "—")}</div>${order.poReference ? `<div>Dealer PO: <strong>${esc(order.poReference)}</strong></div>` : ""}</section>
</div>
<table><thead><tr><th>Product</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
<dl>
  <div><dt>Subtotal</dt><dd>${inr(order.subtotalPaise)}</dd></div>
  <div><dt>Tax</dt><dd>${inr(order.taxPaise)}</dd></div>
  <div class="total"><dt>Total</dt><dd>${inr(order.totalPaise)}</dd></div>
</dl>
<footer class="muted">${dealer.payment_terms ? `<div>Payment terms: ${esc(dealer.payment_terms)}</div>` : ""}<div>Prices are those fixed on the order date.</div></footer>
</body></html>`;
}

/** Bills are made once Delite has accepted the order. */
export const canMakeBill = (status: AdminOrderRow["status"]): boolean => status === "confirmed" || status === "completed";
