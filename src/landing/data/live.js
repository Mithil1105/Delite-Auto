// Real products for the landing page and the 3D explorer, from the same Supabase Edge Functions (Odoo data)
// the store uses. Nothing here is sample data: if a product cannot be loaded, the UI says so and links to the shop.
import { useEffect, useState } from 'react';
import { supabaseCatalogService } from '../../services/catalog/supabaseCatalogService';

export const inr = (n) => '₹' + new Intl.NumberFormat('en-IN').format(n);
export const off = (p) => (p.mrp && p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0);
export const productUrl = (p) => `/product/${p.slug}`;

// a request that never answers must not leave the page on "Loading" for good: 20 s, then one more try
const within = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
const cache = new Map(); // query key -> promise (shared by every card, so each query is requested once)
function query(params) {
  const key = JSON.stringify(params);
  if (!cache.has(key)) {
    const attempt = () => within(supabaseCatalogService.getProductsPage({ page: 1, ...params }), 20000);
    const request = attempt().catch(attempt).then((r) => r.items);
    request.catch(() => cache.delete(key)); // a transient failure can be retried
    cache.set(key, request);
  }
  return cache.get(key);
}

/** { items: Product[] | null (still loading), failed } for one catalogue query; pass null to wait. */
export function useProducts(params) {
  const [state, setState] = useState({ items: null, failed: false });
  const key = params ? JSON.stringify(params) : '';
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    setState({ items: null, failed: false });
    query(JSON.parse(key)).then(
      (items) => live && setState({ items, failed: false }),
      () => live && setState({ items: [], failed: true })
    );
    return () => {
      live = false;
    };
  }, [key]);
  return state;
}

/** One product by Odoo template id: undefined while loading, null when it does not exist / failed. */
export function useProduct(odooId) {
  const { items } = useProducts(odooId ? { pageSize: 1, ids: [odooId] } : null);
  if (!odooId) return null;
  return items === null ? undefined : items[0] || null;
}
