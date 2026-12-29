import { blockFor } from "../../components/ui/usePaging";
import { dealerApi } from "./dealerApi";

// What each screen asks for when it opens. The screens and the shell use the same functions, so an answer the shell
// got ahead of time is the one the screen finds. Order lists are left out: reading them re-sends waiting orders to Odoo.

export const CATALOG_PAGE = 12;
/** Products asked for at once; also the most the server sends. */
export const CATALOG_BLOCK = 48;

export function catalogChoice(params: URLSearchParams) {
  return {
    q: params.get("q") ?? "",
    page: Math.max(1, Math.floor(Number(params.get("page"))) || 1),
    categoryId: Number(params.get("category")) || undefined,
    companyId: Number(params.get("company")) || undefined,
  };
}
export const loadCatalog = (c: { q: string; block: number; categoryId?: number; companyId?: number }) => () =>
  dealerApi.catalog({ q: c.q || undefined, page: c.block, pageSize: CATALOG_BLOCK, categoryId: c.categoryId, companyId: c.companyId });
export const loadCategories = (companyId?: number) => () => dealerApi.categories(companyId);
export const loadInsights = () => dealerApi.insights(90);
export const loadProducts = () => dealerApi.productRequests();
export const loadSupport = () => dealerApi.supportRequests();
export const loadAccount = () => dealerApi.account();
export const loadTeam = () => dealerApi.team();

type Load = () => Promise<unknown>;

/** What the screen at this address will ask for, so it can be asked while the account itself is still loading. */
export function loadsFor(path: string, search: string): Load[] {
  if (path === "/dashboard") return [loadInsights];
  if (path === "/catalog") {
    const c = catalogChoice(new URLSearchParams(search));
    return [loadCatalog({ ...c, block: blockFor(c.page, CATALOG_PAGE, CATALOG_BLOCK).block }), loadCategories(c.companyId)];
  }
  if (path === "/my-products") return [loadProducts];
  if (path === "/support") return [loadSupport];
  if (path === "/account") return [loadAccount, loadTeam];
  return [];
}

/** The screens a dealer is likely to open next. */
export const NEXT_LOADS: Load[] = [loadCatalog({ q: "", block: 1 }), loadCategories(), loadProducts, loadSupport, loadAccount, loadTeam];
