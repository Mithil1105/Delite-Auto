import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Search, X, ChevronUp, ChevronDown, AlertTriangle, GripVertical } from "lucide-react";
import { catalogService } from "../../services/catalog/catalogService";
import type { Product } from "../../data/types";
import { formatINR } from "../../lib/format";
import { phoneArrow, phoneButton, phoneIcon } from "./phone";

const SEARCH_PAGE_SIZE = 12;

/**
 * Reusable Odoo product selector for merchandising rails (Featured/Trending/New Arrivals). Fully
 * controlled: the caller owns the ordered id list, this component only searches/adds/reorders/
 * removes. Never edits product data — search results reuse the same read-only
 * `catalogService.getProductsPage()` the storefront Shop page and ProductBrowser use. Persists
 * (and the caller should persist) only `selectedIds`, never copied name/price/image — see
 * Documentations MD/delite-admin.md, "Odoo-ID-only persistence".
 */
export function AdminProductPicker({
  selectedIds,
  onChange,
  maxItems = 24,
}: {
  selectedIds: number[];
  onChange: (ids: number[]) => void;
  maxItems?: number;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<Map<number, Product>>(new Map());
  const [resolving, setResolving] = useState(true);
  // Products already looked up or picked here; moving or removing one asks for nothing again.
  const known = useRef(new Set<number>());

  useEffect(() => {
    let cancelled = false;
    setSearching(true);
    const handle = setTimeout(() => {
      catalogService
        .getProductsPage({ page: 1, pageSize: SEARCH_PAGE_SIZE, q: q || undefined })
        .then((r) => {
          if (!cancelled) setResults(r.items);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [q]);

  // Resolves the current selection to real product data (for name/image/price display) whenever
  // the id list changes — keyed on the serialized list so identical selections don't re-fetch.
  const key = selectedIds.join(",");
  useEffect(() => {
    const missing = selectedIds.filter((id) => !known.current.has(id));
    if (missing.length === 0) {
      setResolving(false);
      return;
    }
    let cancelled = false;
    setResolving(true);
    catalogService.getProductsPage({ page: 1, pageSize: missing.length, ids: missing }).then((r) => {
      if (cancelled) return;
      missing.forEach((id) => known.current.add(id));
      setSelectedProducts((old) => new Map([...old, ...r.items.map((p) => [p.odooId!, p] as const)]));
      setResolving(false);
    }).catch(() => {
      if (!cancelled) setResolving(false);
    });
    return () => {
      cancelled = true;
    };
    // Deliberately keyed on `key` (serialized ids), not `selectedIds` itself — the array is a new
    // reference every render, which would refetch on every render if used directly.
  }, [key]);

  const add = (product: Product) => {
    if (!product.odooId || selectedIds.includes(product.odooId)) return;
    if (selectedIds.length >= maxItems) return;
    known.current.add(product.odooId);
    setSelectedProducts((old) => new Map(old).set(product.odooId!, product));
    onChange([...selectedIds, product.odooId]);
  };

  const remove = (id: number) => onChange(selectedIds.filter((i) => i !== id));

  const moveTo = (from: number, to: number) => {
    const target = Math.min(Math.max(to, 0), selectedIds.length - 1);
    if (target === from) return;
    const next = [...selectedIds];
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved);
    movedId.current = moved;
    onChange(next);
  };

  // Slides each row from where it was to where it is now, so a change of position can be seen. The product
  // that was moved on purpose is also lit up, because neighbouring products often look nearly the same.
  const rowRefs = useRef(new Map<number, HTMLDivElement>());
  const lastTops = useRef(new Map<number, number>());
  const movedId = useRef<number | null>(null);
  useLayoutEffect(() => {
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    rowRefs.current.forEach((row, id) => {
      const before = lastTops.current.get(id);
      const delta = before === undefined ? 0 : before - row.offsetTop;
      lastTops.current.set(id, row.offsetTop);
      if (still || delta === 0 || !row.animate) return;
      row.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      if (id === movedId.current) row.animate([{ backgroundColor: "rgba(16, 20, 143, 0.18)" }, { backgroundColor: "rgba(16, 20, 143, 0.18)", offset: 0.6 }, { backgroundColor: "transparent" }], { duration: 900 });
    });
    movedId.current = null;
  }, [key]);

  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const endDrag = () => {
    setDragFrom(null);
    setDragOver(null);
  };

  /** Moves a product to the typed position; anything that isn't a number just shows the old one again. */
  const applyPosition = (from: number, input: HTMLInputElement) => {
    const wanted = Number.parseInt(input.value, 10);
    const target = Number.isFinite(wanted) ? Math.min(Math.max(wanted, 1), selectedIds.length) - 1 : from;
    input.value = String(from + 1);
    moveTo(from, target);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div>
        <h3 className="font-display uppercase text-[12px] text-steel-500 mb-2">Add products</h3>
        <div className="relative mb-3">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-steel-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search products…"
            className="w-full h-10 pl-9 pr-3 border border-line text-[13.5px] focus:outline-none focus:border-ink"
          />
        </div>
        <div className={`border border-line divide-y divide-line max-h-[420px] overflow-y-auto transition-opacity duration-150 ${searching && results.length > 0 ? "opacity-60" : ""}`} aria-busy={searching}>
          {searching && results.length === 0 && <div className="p-4 text-[12.5px] text-steel-500">Searching…</div>}
          {!searching && results.length === 0 && <div className="p-4 text-[12.5px] text-steel-500">No products found.</div>}
          {results.map((p) => {
              const already = p.odooId ? selectedIds.includes(p.odooId) : true;
              return (
                <div key={p.id} className="flex items-center gap-2.5 p-2.5">
                  <div className="w-9 h-9 bg-steel-50 shrink-0 overflow-hidden">
                    {p.primaryImage && <img src={p.primaryImage} alt="" className="w-full h-full object-cover" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[12.5px] font-medium line-clamp-1">{p.name}</div>
                    <div className="text-[11px] text-steel-500">
                      {p.sku ?? "—"} · {formatINR(p.price)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => add(p)}
                    disabled={already || selectedIds.length >= maxItems}
                    className={`text-[12px] font-semibold text-brand-700 hover:underline disabled:opacity-40 disabled:no-underline shrink-0 ${phoneButton}`}
                  >
                    {already ? "Added" : "Add"}
                  </button>
                </div>
              );
            })}
        </div>
      </div>

      <div>
        <h3 className="font-display uppercase text-[12px] text-steel-500 mb-2">
          Selected ({selectedIds.length}/{maxItems})
        </h3>
        {selectedIds.length > 1 && (
          <p className="text-[11.5px] text-steel-500 mb-2">Position 1 shows first. Drag a product, type its position number, or use the arrows.</p>
        )}
        <div className="border border-line divide-y divide-line min-h-[120px] max-h-[420px] overflow-y-auto">
          {selectedIds.length === 0 && <div className="p-4 text-[12.5px] text-steel-500">Nothing selected yet.</div>}
          {selectedIds.map((id, i) => {
            const product = selectedProducts.get(id);
            const unresolved = !resolving && !product;
            return (
              <div
                key={id}
                data-testid="picked-product"
                ref={(el) => {
                  if (el) rowRefs.current.set(id, el);
                  else rowRefs.current.delete(id);
                }}
                draggable={selectedIds.length > 1}
                onDragStart={(e) => {
                  e.dataTransfer?.setData("text/plain", String(id));
                  setDragFrom(i);
                }}
                onDragOver={(e) => {
                  if (dragFrom === null) return;
                  e.preventDefault();
                  setDragOver(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null) moveTo(dragFrom, i);
                  endDrag();
                }}
                onDragEnd={endDrag}
                className={`flex items-center gap-2.5 max-lg:gap-1.5 p-2.5 max-lg:p-2 ${dragFrom === i ? "opacity-50" : ""} ${dragOver === i && dragFrom !== i ? "bg-brand-700/10" : ""}`}
              >
                <GripVertical className="w-4 h-4 text-steel-500 shrink-0 cursor-grab max-md:hidden" aria-hidden />
                <input
                  key={`${id}-${i}`}
                  type="number"
                  min={1}
                  max={selectedIds.length}
                  defaultValue={i + 1}
                  aria-label={`Position of ${product?.name ?? `product ${id}`}`}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => applyPosition(i, e.currentTarget)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    applyPosition(i, e.currentTarget);
                  }}
                  className="w-12 max-lg:w-10 h-8 shrink-0 border border-line text-center text-[12.5px] focus:outline-none focus:border-ink"
                />
                <div className="flex flex-col shrink-0">
                  <button type="button" onClick={() => moveTo(i, i - 1)} disabled={i === 0} aria-label="Move up" className={`text-steel-500 hover:text-ink disabled:opacity-30 ${phoneArrow}`}>
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveTo(i, i + 1)}
                    disabled={i === selectedIds.length - 1}
                    aria-label="Move down"
                    className={`text-steel-500 hover:text-ink disabled:opacity-30 ${phoneArrow}`}
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="w-9 h-9 bg-steel-50 shrink-0 overflow-hidden">
                  {product?.primaryImage && <img src={product.primaryImage} alt="" className="w-full h-full object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  {unresolved ? (
                    <div className="flex items-center gap-1.5 text-[12px] text-amber-600">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Unavailable in Odoo (id {id})
                    </div>
                  ) : (
                    <>
                      <div className="text-[12.5px] font-medium line-clamp-1 max-md:line-clamp-2">{product?.name ?? "Loading…"}</div>
                      <div className="text-[11px] text-steel-500">{product ? formatINR(product.price) : ""}</div>
                    </>
                  )}
                </div>
                <button type="button" onClick={() => remove(id)} aria-label="Remove" className={`text-steel-500 hover:text-ink shrink-0 ${phoneIcon}`}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
