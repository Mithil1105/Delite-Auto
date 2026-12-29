// The admin Products page: every product in Odoo that can be sold, live, hidden or archived, with the buttons to hide,
// show, archive and bring back. A product that came from a dealer goes through the dealer rules in productRequests.ts,
// so the dealer's own page and messages stay right. Nothing is ever deleted in Odoo.

import { DealerError } from "./errors.ts";
import { buildStableSlug } from "../odoo/slug.ts";
import { optBool, optInt, optStr, pageParams, type Payload } from "./payload.ts";
import type { DealerRepo, OdooPort } from "./ports.ts";
import { WEBSITE_PRODUCT_STATES, type ProductRequestRow, type WebsiteProduct, type WebsiteProductState } from "./types.ts";

interface Admin { id: string; requestId?: string }
type Handler<A> = (a: A, p: Payload) => Promise<unknown>;

interface Context {
  repo: DealerRepo;
  odoo: OdooPort;
  audit(args: { dealerId: null; actorType: "admin"; actorId: string; event: string; entity: string; newValue: unknown; requestId?: string }): Promise<void>;
}

export function createWebsiteProducts<A extends Admin>({ repo, odoo, audit }: Context, dealerProducts: Record<"products.setVisible" | "products.archive" | "products.unarchive", Handler<A>>, seesDealer: (a: A, dealerId: string) => boolean): Record<string, Handler<A>> {
  function templateIdOf(p: Payload): number {
    const id = optInt(p, "templateId", 1, undefined, "Product");
    if (id === null) throw new DealerError("VALIDATION", "Choose a product");
    return id;
  }

  async function requestFor(a: A, templateId: number): Promise<ProductRequestRow | null> {
    const r = (await repo.productRequestsByTemplate([templateId]))[0] ?? null;
    if (r && !seesDealer(a, r.dealer_id)) throw new DealerError("NOT_FOUND", "Product not found");
    return r;
  }

  async function ask<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof DealerError) throw err;
      throw new DealerError("ODOO_UNAVAILABLE", `Odoo did not answer. Please try again. ${(err instanceof Error ? err.message : "").slice(0, 300)}`.trim());
    }
  }

  async function views(a: A, items: WebsiteProduct[]) {
    const requests = new Map((await repo.productRequestsByTemplate(items.map((i) => i.templateId))).filter((r) => seesDealer(a, r.dealer_id)).map((r) => [r.odoo_template_id, r]));
    const names = new Map<string, string>();
    await Promise.all([...new Set([...requests.values()].map((r) => r.dealer_id))].map(async (id) => names.set(id, (await repo.getDealer(id))?.display_name ?? "Dealer")));
    return items.map((i) => {
      const r = requests.get(i.templateId);
      return { ...i, slug: buildStableSlug(i.name, i.templateId), dealerName: r ? names.get(r.dealer_id)! : null, removalReason: r?.removal_reason ?? null };
    });
  }

  /** Changes a product that has no dealer. */
  async function change(a: A, templateId: number, event: string, next: { active: boolean; published: boolean }, wasActive: boolean) {
    await ask(async () => {
      const state = (await odoo.productStates([templateId])).get(templateId);
      if (!state) throw new DealerError("NOT_FOUND", "This product was deleted in Odoo");
      if (state.active !== wasActive) throw new DealerError("CONFLICT", state.active ? "This product is not archived. Refresh to see the latest" : "This product is archived. Unarchive it first");
      await odoo.setProductState(templateId, next);
    });
    await audit({ dealerId: null, actorType: "admin", actorId: a.id, event, entity: "website_product", newValue: { templateId, ...next }, requestId: a.requestId });
  }

  return {
    "website.products": async (a, p) => {
      const { page, pageSize, offset } = pageParams(p, 20, 50);
      const state = optStr(p, "state", 20);
      if (state && !(WEBSITE_PRODUCT_STATES as readonly string[]).includes(state)) throw new DealerError("VALIDATION", "Status is not valid");
      const { items, total } = await ask(() => odoo.websiteProducts({ text: optStr(p, "search", 100) ?? undefined, state: (state ?? undefined) as WebsiteProductState | undefined, offset, limit: pageSize }));
      return { page, pageSize, total, rows: await views(a, items) };
    },

    /** Every product at once, archived ones too: the page filters and searches them without asking again. */
    "website.allProducts": async (a) => {
      const items = await ask(() => odoo.allWebsiteProducts());
      return { rows: items ? await views(a, items) : null };
    },

    /** One product. A dealer's product that someone deleted in Odoo still opens, so its record can be closed. */
    "website.product": async (a, p) => {
      const templateId = templateIdOf(p);
      const { items } = await ask(() => odoo.websiteProducts({ templateId, offset: 0, limit: 1 }));
      if (items[0]) return { product: (await views(a, items))[0] };
      const r = await requestFor(a, templateId);
      if (!r) throw new DealerError("NOT_FOUND", "This product is not in Odoo any more");
      const [product] = await views(a, [{ templateId, name: r.name, sku: r.sku, pricePaise: r.selling_price_paise ?? 0, imageUrl: null, vehicle: null, brand: r.brand_name, variants: 1, state: "deleted" }]);
      return { product };
    },

    /** For the warning before archiving. Null when Odoo could not say. */
    "website.openOrders": async (_a, p) => ({ count: await odoo.openOrderCount(templateIdOf(p)).catch(() => null) }),

    "website.setVisible": async (a, p) => {
      const templateId = templateIdOf(p);
      const visible = optBool(p, "visible");
      if (visible === undefined) throw new DealerError("VALIDATION", "Choose show or hide");
      const r = await requestFor(a, templateId);
      // Archived here but already brought back in Odoo itself: this puts our record right as well.
      if (r?.status === "archived") await dealerProducts["products.unarchive"](a, { id: r.id, publish: visible });
      else if (r) await dealerProducts["products.setVisible"](a, { id: r.id, visible });
      else await change(a, templateId, visible ? "website_product.shown" : "website_product.hidden", { active: true, published: visible }, true);
      return { state: visible ? "live" : "hidden" };
    },

    "website.archive": async (a, p) => {
      const templateId = templateIdOf(p);
      const r = await requestFor(a, templateId);
      if (r && r.status !== "archived") await dealerProducts["products.archive"](a, { id: r.id, note: p.note });
      else await change(a, templateId, "website_product.archived", { active: false, published: false }, true);
      return { state: "archived" };
    },

    "website.unarchive": async (a, p) => {
      const templateId = templateIdOf(p);
      const publish = optBool(p, "publish") === true;
      const r = await requestFor(a, templateId);
      if (r) await dealerProducts["products.unarchive"](a, { id: r.id, publish });
      else await change(a, templateId, "website_product.unarchived", { active: true, published: publish }, false);
      return { state: publish ? "live" : "hidden" };
    },
  };
}
