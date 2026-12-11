// Which listed products sell the most, worked out from Odoo's sales report. No network code here, so
// it can be tested; catalog-bestsellers supplies the Odoo calls. See Documentations MD/trending-products.md.

/** How many to return: the same as the admin's hand-picked list can hold. */
export const BEST_SELLER_LIMIT = 16;
/** With fewer than this sold recently, look further back so the rail is not almost empty. */
const ENOUGH = 8;
const WINDOWS_DAYS = [90, 365];

/** A `sale.report` read_group row, grouped by product template. */
export interface SalesGroup {
  product_tmpl_id: [number, string] | false;
  product_uom_qty: number;
}

/** Template ids, most units sold first. Returns (negative quantities) count against a product. */
export function rankSales(groups: SalesGroup[], limit = BEST_SELLER_LIMIT): number[] {
  const sold = new Map<number, number>();
  for (const group of groups) {
    if (!group.product_tmpl_id) continue;
    const id = group.product_tmpl_id[0];
    sold.set(id, (sold.get(id) ?? 0) + (group.product_uom_qty || 0));
  }
  return [...sold]
    .filter(([, quantity]) => quantity > 0)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([id]) => id);
}

export function salesDomain(listedIds: number[], since: Date): unknown[] {
  return [
    // everything confirmed: point-of-sale rows use other state names than website and sales orders
    ["state", "not in", ["draft", "sent", "cancel"]],
    ["date", ">=", `${since.toISOString().slice(0, 10)} 00:00:00`],
    // only products on the website, which keeps fitting charges and delivery lines out
    ["product_tmpl_id", "in", listedIds],
  ];
}

export async function findBestSellers(
  listedIds: number[],
  readSales: (domain: unknown[]) => Promise<SalesGroup[]>,
  now = new Date()
): Promise<{ ids: number[]; days: number }> {
  let result = { ids: [] as number[], days: WINDOWS_DAYS[0] };
  for (const days of WINDOWS_DAYS) {
    const since = new Date(now.getTime() - days * 86_400_000);
    result = { ids: rankSales(await readSales(salesDomain(listedIds, since))), days };
    if (result.ids.length >= ENOUGH) break;
  }
  return result;
}
