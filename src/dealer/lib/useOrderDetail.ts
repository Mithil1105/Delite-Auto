import { useCallback } from "react";
import { useApi } from "../ui";

const photoUrl = (templateId: number) => `${((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "").replace(/\/$/, "")}/functions/v1/catalog-media?model=product.template&id=${templateId}&field=image_1024`;

/** One order, shown in two steps: `stored` answers from the database and appears quickly, then
 * `live` adds what only Odoo knows (current status, shipments, the full photo gallery). */
export function useOrderDetail<T extends { order: { id: string }; items: { templateId: number; imageUrl: string | null }[] }>(id: string, stored: () => Promise<T>, live: () => Promise<T>) {
  const first = useApi(stored, [id]);
  const second = useApi(live, [id]);
  // A previous order's answer must never show under this one.
  const mine = (d: T | null) => (d && d.order.id === id ? d : null);
  const best = mine(second.data) ?? mine(first.data);
  const data = best && { ...best, items: best.items.map((item) => ({ ...item, imageUrl: item.imageUrl ?? photoUrl(item.templateId) })) };
  const error = !best && !second.loading ? (second.error ?? first.error) : null;
  const { reload: reloadFirst } = first;
  const { reload: reloadSecond } = second;
  const reload = useCallback(() => {
    reloadFirst();
    reloadSecond();
  }, [reloadFirst, reloadSecond]);
  return { data: data as T | null, error, loading: !best && !error, reload };
}
