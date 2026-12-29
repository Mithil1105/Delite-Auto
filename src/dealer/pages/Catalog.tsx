import { useState } from "react";
import { Pager } from "../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../components/ui/usePaging";
import { Link, useSearchParams } from "react-router-dom";
import type { CatalogProduct } from "../lib/dealerApi";
import { CATALOG_BLOCK, CATALOG_PAGE, catalogChoice, loadCatalog, loadCategories } from "../lib/pageLoads";
import { productPath } from "../lib/slug";
import { btnOutline, EmptyState, ErrorState, money, PageLoading, ProductThumb, staleList, useApi } from "../ui";
import { AddToCartButton } from "../../components/product/AddToCartButton";
import { quickAddQuantity, useDealerCart } from "../cart/cartActions";
import { ApiError } from "../lib/transport";

export const taxNote = (basis: "exclusive" | "inclusive" | null) => (basis === "inclusive" ? "incl. tax" : "excl. tax");

export const REASONS: Record<string, string> = {
  no_price: "Pricing pending — not orderable yet",
  unavailable: "Currently unavailable",
  out_of_stock: "Out of stock",
  not_orderable: "Not orderable right now",
};

export function Catalog() {
  const [params, setParams] = useSearchParams();
  const { q, page, categoryId, companyId } = catalogChoice(params);
  const { block, rowsOnPage } = blockFor(page, CATALOG_PAGE, CATALOG_BLOCK);
  const { data, error, loading, reload } = useApi(loadCatalog({ q, block, categoryId, companyId }), [q, block, categoryId, companyId]);
  const cats = useApi(loadCategories(companyId), [companyId]);

  const update = (next: Record<string, string | undefined>, replace = false) => {
    const out = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) out.set(k, v);
      else out.delete(k);
    }
    setParams(out, { replace });
  };
  const totalPages = data ? pagesFor(data.total, CATALOG_PAGE) : 1;
  const { go: goPage, listTop } = usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage: (p, replace) => update({ page: String(p) }, replace) });
  const categories = cats.data?.categories ?? [];
  const activeCategory = categories.find((c) => c.id === categoryId);
  const companies = categories.filter((c) => c.company);
  const types = categories.filter((c) => !c.company);
  const activeCompany = companies.find((c) => c.id === companyId);

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div>
          <h1 className="text-2xl font-semibold">My catalogue</h1>
          <p className="text-[13.5px] text-steel-500" aria-live="polite">{data ? `${data.total} product${data.total === 1 ? "" : "s"}${activeCompany ? ` from ${activeCompany.name}` : ""}${activeCategory ? ` in ${activeCategory.name}` : ""}${q ? ` matching “${q}”` : ""}` : " "}</p>
        </div>
      </div>

      {(companies.length > 0 || types.length > 0) && (
        <div className="flex flex-wrap gap-3 mb-5">
          {companies.length > 0 && (
            // A category may not exist under another company, so changing company starts it afresh.
            <FilterSelect label="Company" allLabel="All companies" options={companies} selected={companyId} onSelect={(id) => update({ company: id, category: undefined, page: undefined })} />
          )}
          {types.length > 0 && <FilterSelect label="Category" allLabel="All categories" options={types} selected={categoryId} onSelect={(id) => update({ category: id, page: undefined })} />}
        </div>
      )}

      {error && <ErrorState error={error} onRetry={reload} />}
      {loading && !error && !data?.items.length && <PageLoading />}
      {!loading && !error && data && data.items.length === 0 && (
        q || categoryId || companyId ? (
          <EmptyState title="No results" action={<button type="button" className={btnOutline} onClick={() => update({ q: undefined, company: undefined, category: undefined, page: undefined })}>Clear filters</button>}>Nothing in your catalogue matches{q ? ` “${q}”` : " those filters"}.</EmptyState>
        ) : (
          <EmptyState title="No products assigned yet">Delite hasn't opened any products for your account yet. Please contact your representative.</EmptyState>
        )
      )}
      {!error && data && data.items.length > 0 && (
        <div className={staleList(loading)} aria-busy={loading}>
          {listTop}
          <Pager className="mb-4" page={page} totalPages={totalPages} onPage={goPage} />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {rowsOnPage(data.items).map((p) => <ProductCard key={p.templateId} product={p} />)}
          </div>
          <Pager className="mt-6" page={page} totalPages={totalPages} onPage={goPage} />
        </div>
      )}
    </div>
  );
}

function FilterSelect({ label, allLabel, options, selected, onSelect }: { label: string; allLabel: string; options: { id: number; name: string; count: number }[]; selected: number | undefined; onSelect: (id: string | undefined) => void }) {
  return (
    <label className="flex items-center gap-2 max-sm:w-full text-[12.5px] font-medium text-steel-500">
      <span className="max-sm:w-16 max-sm:shrink-0">{label}</span>
      <select value={selected ?? ""} onChange={(e) => onSelect(e.target.value || undefined)} className="h-10 min-w-0 flex-1 sm:flex-none sm:min-w-[200px] sm:max-w-[280px] rounded-md border border-line bg-white px-3 text-[14px] font-normal text-ink focus:outline-none focus:border-ink">
        <option value="">{allLabel}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.count})</option>)}
      </select>
    </label>
  );
}

/** `onSelect` replaces the link to the product page (used by the admin's read-only preview). */
export function ProductCard({ product, onSelect }: { product: CatalogProduct; onSelect?: () => void }) {
  const addToCart = useDealerCart();
  const [problem, setProblem] = useState<string | null>(null);
  const orderable = product.variants.some((v) => v.orderable);
  const basis = product.variants.find((v) => v.pricePaise !== null)?.taxBasis ?? null;
  const hasTiers = product.variants.some((v) => v.tiers.length > 1);
  const reason = product.variants.find((v) => !v.orderable)?.unavailableReason;
  const className = "card-surface rounded-lg p-4 flex flex-col gap-3 hover:shadow-lift transition-shadow";
  const body = (
    <>
      <ProductThumb url={product.imageUrl} name={product.name} className="w-full h-36" />
      <div>
        <div className="text-[14px] font-medium leading-snug line-clamp-2 break-words">{product.name}</div>
        <div className="text-[12px] text-steel-500 mt-0.5">{product.sku ? `SKU ${product.sku}` : product.categories[0]}{product.variants.length > 1 ? ` · ${product.variants.length} variants` : ""}</div>
      </div>
      <div className="mt-auto">
        {product.fromPricePaise !== null ? (
          <div className="price font-semibold text-[16px]">
            {product.variants.length > 1 ? <span className="text-[12px] font-normal text-steel-500">From </span> : null}
            {money(product.fromPricePaise)} <span className="font-sans text-[11.5px] font-normal text-steel-500">{taxNote(basis)}</span>
          </div>
        ) : (
          <div className="text-[12.5px] text-steel-500">{REASONS.no_price}</div>
        )}
        {hasTiers && <div className="text-[12px] text-emerald-700 mt-1">Volume pricing available</div>}
        {!orderable && product.fromPricePaise !== null && <div className="text-[12px] text-amber-700 mt-1">{REASONS[reason ?? "unavailable"]}</div>}
      </div>
    </>
  );
  if (onSelect) return <button type="button" onClick={onSelect} className={`${className} text-left`}>{body}</button>;
  if (!addToCart) return <Link to={productPath(product)} className={className}>{body}</Link>;
  const only = product.variants.length === 1 ? product.variants[0] : null;
  const firstAdd = only ? quickAddQuantity(only, 0) : 1;
  return (
    // `data-product-card` is how the fly-to-cart animation finds this card's photo.
    <div data-product-card className={className}>
      <Link to={productPath(product)} className="flex flex-col gap-3 flex-1">{body}</Link>
      {orderable && only && (
        <div>
          {firstAdd > 1 && <p className="text-[12px] text-steel-500 mb-1">Minimum order {firstAdd}</p>}
          <AddToCartButton
            className="w-full"
            onAdd={() => {
              setProblem(null);
              addToCart(product, only).catch((err) => setProblem(err instanceof ApiError ? err.message : "Couldn't add to cart"));
            }}
          />
        </div>
      )}
      {/* Never pick a variant for the dealer: choose it on the product page. */}
      {orderable && !only && <Link to={productPath(product)} className="btn-pill-outline w-full !py-2.5">Select Options</Link>}
      {problem && <p role="alert" className="text-[12px] text-sale">{problem}</p>}
    </div>
  );
}
