// Products a dealer offers to sell on Delite. The dealer sends the details, an admin approves, asks for
// changes or rejects, and only an approval creates the product in Odoo. A dealer can never publish. An approved
// product is only ever archived in Odoo, never deleted, so old orders keep it and it can come back.
// See Documentations MD/dealer-product-requests.md.

import { DealerError } from "./errors.ts";
import { buildStableSlug } from "../odoo/slug.ts";
import { sniffImage } from "../uploads/sniff.ts";
import { optBool, optInt, optStr, pageParams, reqInt, reqStr, reqUuid, type Payload } from "./payload.ts";
import type { DealerRepo, NotifierPort, OdooPort, PhotoPort, ProductRequestFields } from "./ports.ts";
import { GST_RATES, PRODUCT_DEALER_EVENTS, PRODUCT_DECISIONS, PRODUCT_REFUSED, PRODUCT_REQUEST_STATUSES, PRODUCT_VEHICLES, type AuditRow, type DealerRow, type ProductRequestRow, type ProductRequestStatus, type ProductVehicle } from "./types.ts";

export const MAX_PRODUCT_PHOTOS = 6;
const MAX_WAITING = 30;
/** A photo travels inside a JSON request, which is capped at 1.6 MB. The browser shrinks it first. */
const MAX_PHOTO_BASE64 = 1_500_000;
/** After this long an approval that never finished (the server stopped part-way) may be tried again. */
const STALE_PUBLISH_MS = 3 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PRICE_PAISE = 1_000_000_000;

interface Admin { id: string; requestId?: string }
interface Session { dealer: DealerRow; user: { auth_user_id: string }; requestId?: string }

interface Context<A extends Admin> {
  repo: DealerRepo;
  odoo: OdooPort;
  photos?: PhotoPort;
  notifier?: NotifierPort;
  now: () => Date;
  audit(args: { dealerId: string; actorType: "admin" | "dealer"; actorId: string; event: string; entity: string; entityId: string; oldValue?: unknown; newValue?: unknown; requestId?: string }): Promise<void>;
  notifyRealtime(channel: string, event: string, payload: Record<string, unknown>): Promise<void>;
  mustDealer(id: string): Promise<DealerRow>;
  inScope(actor: A, dealerId: string): boolean;
  scopeIds(actor: A): string[] | undefined;
}

type OdooState = "live" | "hidden" | "archived" | "deleted";
type OdooStates = Map<number, OdooState>;

const numberOf = (r: ProductRequestRow) => `PRD-${String(r.request_number).padStart(5, "0")}`;

export function createProductRequests<A extends Admin>(ctx: Context<A>) {
  const { repo, odoo } = ctx;

  function photoStore(): PhotoPort {
    if (!ctx.photos) throw new DealerError("VALIDATION", "Photo storage is not set up yet");
    return ctx.photos;
  }

  async function options() {
    try {
      return await odoo.productOptions();
    } catch {
      throw new DealerError("ODOO_UNAVAILABLE", "The product categories are temporarily unavailable. Please try again shortly");
    }
  }

  /** Brand and type must be real Odoo categories, and their names always come from Odoo. */
  async function category(kind: "brands" | "types", id: number | null): Promise<{ id: number; name: string } | null> {
    if (id === null) return null;
    const found = (await options())[kind].find((o) => o.id === id);
    if (!found) throw new DealerError("VALIDATION", kind === "brands" ? "Choose a brand from the list" : "Choose a product type from the list");
    return found;
  }

  function vehicleOf(p: Payload): ProductVehicle {
    const v = reqStr(p, "vehicle", 10, "Vehicle type");
    if (!(PRODUCT_VEHICLES as readonly string[]).includes(v)) throw new DealerError("VALIDATION", "Choose car, bike or both");
    return v as ProductVehicle;
  }

  function describe(p: Payload): { name: string; description: string } {
    const name = reqStr(p, "name", 150, "Product name");
    const description = reqStr(p, "description", 4000, "Description");
    if (name.length < 5) throw new DealerError("VALIDATION", "Product name needs at least 5 characters");
    if (description.length < 20) throw new DealerError("VALIDATION", "Description needs at least 20 characters");
    return { name, description };
  }

  async function fieldsFrom(s: Session, p: Payload): Promise<ProductRequestFields> {
    const photos = p.photos;
    if (!Array.isArray(photos) || photos.length < 1 || photos.length > MAX_PRODUCT_PHOTOS) throw new DealerError("VALIDATION", `Add between 1 and ${MAX_PRODUCT_PHOTOS} photos`);
    // Only this dealer's own uploads: a path is always "<dealer id>/<random>.<ext>".
    const own = new RegExp(`^${s.dealer.id}/[0-9a-f-]{36}\\.(jpg|png|webp)$`);
    if (new Set(photos).size !== photos.length || !photos.every((x) => typeof x === "string" && own.test(x))) throw new DealerError("VALIDATION", "One of the photos is not valid. Please add it again");
    const gst = reqInt(p, "gstRate", 0, 100, "GST rate");
    if (!(GST_RATES as readonly number[]).includes(gst)) throw new DealerError("VALIDATION", "Choose a GST rate from the list");
    const hsn = optStr(p, "hsnCode", 8, "HSN code");
    if (hsn && !/^\d{4,8}$/.test(hsn)) throw new DealerError("VALIDATION", "HSN code must be 4 to 8 digits");
    const barcode = optStr(p, "barcode", 20, "Barcode");
    if (barcode && !/^[A-Za-z0-9-]+$/.test(barcode)) throw new DealerError("VALIDATION", "Barcode can only have letters, numbers and hyphens");
    const words = describe(p);
    const vehicle = vehicleOf(p);
    const brand = await category("brands", optInt(p, "brandId", 1, undefined, "Brand"));
    const type = await category("types", optInt(p, "typeId", 1, undefined, "Product type"));
    return {
      ...words,
      vehicle,
      brand_id: brand?.id ?? null,
      // A brand Delite does not list yet is kept as text for the admin to see.
      brand_name: brand?.name ?? optStr(p, "brandName", 80, "Brand"),
      type_id: type?.id ?? null,
      type_name: type?.name ?? null,
      sku: optStr(p, "sku", 60, "SKU"),
      barcode,
      fits: optStr(p, "fits", 500, "Fits"),
      dealer_price_paise: reqInt(p, "dealerPricePaise", 100, MAX_PRICE_PAISE, "Your price"),
      gst_rate: gst,
      hsn_code: hsn,
      quantity: reqInt(p, "quantity", 1, 1_000_000, "Quantity"),
      weight_grams: optInt(p, "weightGrams", 1, 1_000_000, "Weight"),
      photos: photos as string[],
    };
  }

  /** What both sides see. */
  const view = (r: ProductRequestRow, urls: Map<string, string>, states: OdooStates = new Map()) => {
    const odooState = (r.odoo_template_id && states.get(r.odoo_template_id)) || null;
    return {
    id: r.id,
    number: numberOf(r),
    status: r.status,
    name: r.name,
    description: r.description,
    sku: r.sku,
    barcode: r.barcode,
    vehicle: r.vehicle,
    brandId: r.brand_id,
    brandName: r.brand_name,
    typeId: r.type_id,
    typeName: r.type_name,
    fits: r.fits,
    dealerPricePaise: r.dealer_price_paise,
    gstRate: r.gst_rate,
    hsnCode: r.hsn_code,
    quantity: r.quantity,
    weightGrams: r.weight_grams,
    photos: r.photos.map((path) => ({ path, url: urls.get(path) ?? null })),
    note: r.admin_note,
    removalReason: r.removal_reason,
    /** What Odoo says right now; null when it was not asked or did not answer. */
    odooState,
    published: odooState ? odooState === "live" : r.published,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    };
  };
  /** To a dealer, "being created in Odoo" is still "waiting for Delite". */
  const dealerView = (r: ProductRequestRow, urls: Map<string, string>, states?: OdooStates) => {
    const seen = view(r, urls, states);
    return {
      ...seen,
      status: r.status === "publishing" ? "pending" : r.status,
      /** Its page on the website (`/product/<liveSlug>`), only while shoppers can open it. */
      liveSlug: r.status === "approved" && seen.published && r.odoo_template_id ? buildStableSlug(r.name, r.odoo_template_id) : null,
    };
  };
  const adminView = (r: ProductRequestRow, urls: Map<string, string>, states?: OdooStates) => ({ ...view(r, urls, states), sellingPricePaise: r.selling_price_paise, odooTemplateId: r.odoo_template_id, lastError: r.last_error });

  async function urlsFor(rows: ProductRequestRow[]): Promise<Map<string, string>> {
    const paths = rows.flatMap((r) => r.photos);
    if (paths.length === 0 || !ctx.photos) return new Map();
    // A photo link that can't be made must not hide the request itself.
    return ctx.photos.urls(paths).catch(() => new Map());
  }

  /** Someone may have hidden, archived or deleted a product in Odoo itself. If Odoo is down the list still opens. */
  async function statesFor(rows: ProductRequestRow[]): Promise<OdooStates> {
    const ids = [...new Set(rows.flatMap((r) => (r.odoo_template_id ? [r.odoo_template_id] : [])))];
    if (ids.length === 0) return new Map();
    try {
      const found = await odoo.productStates(ids);
      return new Map(ids.map((id) => {
        const s = found.get(id);
        return [id, !s ? "deleted" : !s.active ? "archived" : s.published ? "live" : "hidden"];
      }));
    } catch {
      return new Map();
    }
  }

  async function mustRequest(a: A, p: Payload): Promise<ProductRequestRow> {
    const row = await repo.getProductRequest(reqUuid(p, "id", "Request"));
    if (!row || !ctx.inScope(a, row.dealer_id)) throw new DealerError("NOT_FOUND", "Request not found");
    return row;
  }

  const CHANGED = "This request was changed by someone else. Refresh and check it again";

  async function decide(a: A, p: Payload, status: "changes_needed" | "rejected") {
    const row = await mustRequest(a, p);
    const note = reqStr(p, "note", 1000, status === "rejected" ? "Reason" : "What to change");
    if (row.status !== "pending") throw new DealerError("CONFLICT", "Only a request that is waiting can be answered");
    const updated = await repo.updateProductRequestIf(row.id, { status: "pending", updatedAt: row.updated_at }, { status, admin_note: note });
    if (!updated) throw new DealerError("CONFLICT", CHANGED);
    await announce(a, updated, status === "rejected" ? "product.rejected" : "product.changes_requested", { name: row.name, note }, status === "rejected" ? "not accepted" : "sent back for changes");
    return { request: adminView(updated, await urlsFor([updated])) };
  }

  async function announce(a: A, row: ProductRequestRow, event: string, newValue: Record<string, unknown>, outcome: string | null) {
    const dealer = await ctx.mustDealer(row.dealer_id);
    await ctx.audit({ dealerId: dealer.id, actorType: "admin", actorId: a.id, event, entity: "product_request", entityId: row.id, newValue: { number: numberOf(row), ...newValue }, requestId: a.requestId });
    // Hiding and showing can be switched often, so those send no email; the dealer's page still updates.
    if (outcome) await ctx.notifier?.productDecision({ dealer, request: row, outcome }).catch(() => {});
    await ctx.notifyRealtime(`dealer-orders:${dealer.id}`, "portal_updated", {});
    await ctx.notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
  }

  async function refused(a: A, row: ProductRequestRow, tried: "approve" | "archive" | "unarchive" | "show" | "hide", error: string) {
    await ctx.audit({ dealerId: row.dealer_id, actorType: "admin", actorId: a.id, event: PRODUCT_REFUSED, entity: "product_request", entityId: row.id, newValue: { number: numberOf(row), name: row.name, tried, error }, requestId: a.requestId });
  }

  /** The dealers this admin may see, narrowed to one when a dealer's own page asks. */
  function dealersFor(a: A, p: Payload): string[] | undefined {
    const scope = ctx.scopeIds(a);
    if (!p.dealerId) return scope;
    const dealerId = reqUuid(p, "dealerId", "Dealer");
    return (scope ?? [dealerId]).filter((id) => id === dealerId);
  }

  /** Changes the product in Odoo first, so a failure there leaves everything as it was. */
  async function inOdoo(a: A, row: ProductRequestRow, tried: "archive" | "unarchive" | "show" | "hide", work: () => Promise<void>) {
    try {
      await work();
    } catch (err) {
      if (err instanceof DealerError) throw err;
      const message = (err instanceof Error ? err.message : "").slice(0, 300);
      await refused(a, row, tried, message);
      throw new DealerError("ODOO_UNAVAILABLE", `Odoo did not accept this, so nothing was changed. ${message}`.trim());
    }
  }

  /** Log entries as the admin's lists show them, each with its product as it is now. */
  async function historyRows(rows: AuditRow[], changes?: Record<string, number>) {
    const unique = (ids: (string | null)[]) => [...new Set(ids.filter((id): id is string => !!id))];
    const [requests, dealers, people] = await Promise.all([
      Promise.all(unique(rows.map((r) => r.entity_id)).map((id) => repo.getProductRequest(id))).then((list) => list.filter((r): r is ProductRequestRow => !!r)),
      Promise.all(unique(rows.map((r) => r.dealer_id)).map((id) => repo.getDealer(id))),
      // A name that can't be looked up must not hide the history.
      repo.accountNames(unique(rows.map((r) => (r.actor_type === "admin" ? r.actor_id : null)))).catch((): Record<string, string> => ({})),
    ]);
    const [urls, states] = await Promise.all([urlsFor(requests), statesFor(requests)]);
    const dealerNames = new Map(dealers.flatMap((d) => (d ? [[d.id, d.display_name] as const] : [])));
    const products = new Map(requests.map((r) => [r.id, { ...adminView(r, urls, states), dealerId: r.dealer_id, dealerName: dealerNames.get(r.dealer_id) ?? "Dealer" }]));
    return rows.map((r) => ({
      id: r.id, at: r.created_at, actorType: r.actor_type, actorId: r.actor_id,
      actorName: r.actor_type === "admin" ? people[r.actor_id ?? ""] : dealerNames.get(r.dealer_id ?? ""),
      event: r.event_type, entity: r.entity, entityId: r.entity_id, oldValue: r.old_value, newValue: r.new_value,
      dealerId: r.dealer_id, dealerName: dealerNames.get(r.dealer_id ?? "") ?? "Dealer",
      /** The product as it is now; null when the dealer deleted it. */
      product: products.get(r.entity_id ?? "") ?? null,
      ...(changes ? { changes: changes[r.entity_id ?? String(r.id)] } : {}),
    }));
  }

  /** What the admin deleted from the history. An item that was in the bin long enough goes for good here. */
  async function binFor(dealerIds?: string[]) {
    const [rows, days] = await Promise.all([repo.listProductBin(dealerIds), repo.productBinDays()]);
    const limit = ctx.now().getTime() - days * DAY_MS;
    for (const r of rows) {
      if (!r.deleted_at || Date.parse(r.deleted_at) > limit) continue;
      if (await repo.updateProductBinIf(r.request_id, r.deleted_at, { purged_upto: r.upto, deleted_at: null })) Object.assign(r, { purged_upto: r.upto, deleted_at: null });
    }
    return { rows, days };
  }

  async function ownRequest(s: Session, p: Payload): Promise<ProductRequestRow> {
    const row = await repo.getProductRequest(reqUuid(p, "id", "Product"));
    if (row?.dealer_id !== s.dealer.id) throw new DealerError("NOT_FOUND", "Product not found");
    return row;
  }

  async function dealerDid(s: Session, row: ProductRequestRow, event: string, newValue: Record<string, unknown>) {
    await ctx.audit({ dealerId: s.dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event, entity: "product_request", entityId: row.id, newValue: { number: numberOf(row), name: row.name, ...newValue }, requestId: s.requestId });
    await ctx.notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
  }

  return {
    dealer: {
      "products.options": async () => options(),

      "products.list": async (s: Session) => {
        const { rows } = await repo.listProductRequests({ dealerId: s.dealer.id, offset: 0, limit: 100 });
        const [urls, states] = await Promise.all([urlsFor(rows), statesFor(rows)]);
        return { requests: rows.map((r) => dealerView(r, urls, states)) };
      },

      /** Only a product that never reached Odoo. An approved one has to be asked for: see askRemoval. */
      "products.delete": async (s: Session, p: Payload) => {
        const row = await ownRequest(s, p);
        if (!["pending", "changes_needed", "rejected"].includes(row.status) || row.odoo_template_id) throw new DealerError("CONFLICT", "This product is already with Delite. Ask Delite to remove it instead");
        if (!(await repo.deleteProductRequestIf(row.id, { status: row.status, updatedAt: row.updated_at }))) throw new DealerError("CONFLICT", "Delite is looking at this product right now. Refresh to see the latest");
        await ctx.photos?.remove(row.photos).catch(() => {}); // a leftover private photo is harmless
        await dealerDid(s, row, "product.deleted", {});
        return { ok: true };
      },

      "products.askRemoval": async (s: Session, p: Payload) => {
        const row = await ownRequest(s, p);
        const reason = reqStr(p, "reason", 1000, "Reason");
        if (row.status !== "approved" || row.removal_reason) throw new DealerError("CONFLICT", row.removal_reason ? "You already asked Delite to remove this product" : "Only an approved product can be removed this way");
        const updated = await repo.updateProductRequestIf(row.id, { status: "approved", updatedAt: row.updated_at }, { removal_reason: reason, admin_note: null });
        if (!updated) throw new DealerError("CONFLICT", "This product was just changed. Refresh to see the latest");
        await dealerDid(s, updated, "product.removal_asked", { reason });
        await ctx.notifier?.productRemovalAsked({ dealer: s.dealer, request: updated }).catch(() => {});
        return { ok: true };
      },

      "products.cancelRemoval": async (s: Session, p: Payload) => {
        const row = await ownRequest(s, p);
        const updated = row.removal_reason && row.status === "approved" ? await repo.updateProductRequestIf(row.id, { status: "approved", updatedAt: row.updated_at }, { removal_reason: null }) : null;
        if (!updated) throw new DealerError("CONFLICT", "Delite already answered this. Refresh to see the latest");
        await dealerDid(s, updated, "product.removal_cancelled", {});
        return { ok: true };
      },

      "products.uploadPhoto": async (s: Session, p: Payload) => {
        const data = reqStr(p, "data", MAX_PHOTO_BASE64, "Photo");
        let bytes: Uint8Array;
        try {
          bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        } catch {
          throw new DealerError("VALIDATION", "That photo could not be read");
        }
        const kind = sniffImage(bytes);
        if (!kind) throw new DealerError("VALIDATION", "Only JPEG, PNG or WebP photos can be added");
        const path = `${s.dealer.id}/${crypto.randomUUID()}.${kind.ext}`;
        await photoStore().save(path, bytes, kind.mime);
        return { path };
      },

      /** Sends a new product, or an edited one that is still waiting or was sent back. */
      "products.save": async (s: Session, p: Payload) => {
        const id = p.id ? reqUuid(p, "id", "Request") : null;
        const existing = id ? await repo.getProductRequest(id) : null;
        if (id && existing?.dealer_id !== s.dealer.id) throw new DealerError("NOT_FOUND", "Request not found");
        if (existing && existing.status !== "pending" && existing.status !== "changes_needed") throw new DealerError("CONFLICT", "This product has already been decided and can't be changed here");
        const fields = await fieldsFrom(s, p);
        let row: ProductRequestRow | null;
        if (existing) {
          row = await repo.updateProductRequestIf(existing.id, { status: existing.status, updatedAt: existing.updated_at }, { ...fields, status: "pending", admin_note: null, last_error: null });
          if (!row) throw new DealerError("CONFLICT", "Delite is looking at this product right now. Refresh to see the latest");
        } else {
          const waiting = await repo.listProductRequests({ dealerId: s.dealer.id, status: "pending", offset: 0, limit: 1 });
          if (waiting.total >= MAX_WAITING) throw new DealerError("CONFLICT", `You already have ${MAX_WAITING} products waiting for approval`);
          row = await repo.insertProductRequest({ ...fields, dealer_id: s.dealer.id, created_by: s.user.auth_user_id });
        }
        await ctx.audit({ dealerId: s.dealer.id, actorType: "dealer", actorId: s.user.auth_user_id, event: existing ? "product.updated" : "product.submitted", entity: "product_request", entityId: row.id, newValue: { number: numberOf(row), name: row.name, dealerPricePaise: row.dealer_price_paise }, requestId: s.requestId });
        // One email per product: edits while it waits only refresh the admin's screen.
        if (existing?.status !== "pending") await ctx.notifier?.productSubmitted({ dealer: s.dealer, request: row }).catch(() => {});
        await ctx.notifyRealtime("admin-dealer-orders", "pending_count_changed", {});
        return { request: dealerView(row, await urlsFor([row])) };
      },
    },

    admin: {
      "products.options": async () => options(),

      "products.list": async (a: A, p: Payload) => {
        const { page, pageSize, offset } = pageParams(p, 20, 50);
        const status = optStr(p, "status", 20);
        if (status && !(PRODUCT_REQUEST_STATUSES as readonly string[]).includes(status)) throw new DealerError("VALIDATION", "Status is not valid");
        const { rows, total } = await repo.listProductRequests({ onlyIds: dealersFor(a, p), status: (status ?? undefined) as ProductRequestStatus | undefined, askedRemoval: optBool(p, "askedRemoval") === true, offset, limit: pageSize });
        const [urls, states] = await Promise.all([urlsFor(rows), statesFor(rows)]);
        const names = new Map<string, string>();
        for (const id of new Set(rows.map((r) => r.dealer_id))) names.set(id, (await repo.getDealer(id))?.display_name ?? "Dealer");
        return { page, pageSize, total, rows: rows.map((r) => ({ ...adminView(r, urls, states), dealerId: r.dealer_id, dealerName: names.get(r.dealer_id)! })) };
      },

      /** Everything that waits for an admin: new products, and dealers asking to remove one. */
      "products.openCount": async (a: A, p: Payload) => {
        const onlyIds = dealersFor(a, p);
        const [waiting, removals] = await Promise.all([
          repo.listProductRequests({ onlyIds, status: "pending", offset: 0, limit: 1 }),
          repo.listProductRequests({ onlyIds, askedRemoval: true, offset: 0, limit: 1 }),
        ]);
        return { count: waiting.total + removals.total, removals: removals.total };
      },

      /** Who decided what, and when. `show` is one event, "decisions" (the default), "admin", "dealer" or "all".
       * `perProduct` gives one line per product, its newest, with the number of `changes`. */
      "products.history": async (a: A, p: Payload) => {
        const { page, pageSize, offset } = pageParams(p, 20, 100);
        const show = optStr(p, "show", 40) ?? "decisions";
        const all: readonly string[] = [...PRODUCT_DECISIONS, PRODUCT_REFUSED, ...PRODUCT_DEALER_EVENTS];
        const events = show === "all" ? all : show === "decisions" ? PRODUCT_DECISIONS : show === "admin" ? [...PRODUCT_DECISIONS, PRODUCT_REFUSED] : show === "dealer" ? PRODUCT_DEALER_EVENTS : all.filter((e) => e === show);
        if (events.length === 0) throw new DealerError("VALIDATION", "Filter is not valid");
        const day = (key: string) => {
          const raw = optStr(p, key, 40);
          if (raw && Number.isNaN(Date.parse(raw))) throw new DealerError("VALIDATION", "Date is not valid");
          return raw ? new Date(raw).toISOString() : undefined;
        };
        const perProduct = optBool(p, "perProduct") ?? false;
        const { rows, total, changes } = await repo.listProductHistory({
          events: [...events],
          dealerIds: dealersFor(a, p),
          requestId: p.requestId ? reqUuid(p, "requestId", "Product") : undefined,
          search: optStr(p, "search", 80) ?? undefined,
          fromIso: day("from"),
          toIso: day("to"),
          perProduct,
          hiddenUpto: perProduct ? new Map((await binFor(dealersFor(a, p))).rows.map((r) => [r.request_id, r.upto])) : undefined,
          offset,
          limit: pageSize,
        });
        return { page, pageSize, total, rows: await historyRows(rows, changes) };
      },

      /** Takes one product out of the admin's History and into the recycle bin. The dealer sees no difference. */
      "products.historyDelete": async (a: A, p: Payload) => {
        const requestId = reqUuid(p, "id", "Product");
        const { rows: [newest] } = await repo.listProductHistory({ events: [...PRODUCT_DECISIONS], dealerIds: ctx.scopeIds(a), requestId, offset: 0, limit: 1 });
        if (!newest?.dealer_id) throw new DealerError("NOT_FOUND", "This product has no history");
        const before = (await binFor([newest.dealer_id])).rows.find((r) => r.request_id === requestId);
        if (before && before.upto >= newest.id) throw new DealerError("CONFLICT", "This was already deleted. Refresh to see the latest");
        await repo.saveProductBin({ request_id: requestId, dealer_id: newest.dealer_id, upto: newest.id, purged_upto: before?.purged_upto ?? 0, deleted_at: ctx.now().toISOString(), deleted_by: a.id });
        return { ok: true };
      },

      "products.historyRestore": async (a: A, p: Payload) => {
        const requestId = reqUuid(p, "id", "Product");
        const row = (await binFor(ctx.scopeIds(a))).rows.find((r) => r.request_id === requestId);
        if (!row?.deleted_at || !(await repo.updateProductBinIf(requestId, row.deleted_at, { upto: row.purged_upto, deleted_at: null }))) throw new DealerError("CONFLICT", "This is not in the recycle bin any more");
        return { ok: true };
      },

      /** The recycle bin, last deleted first. */
      "products.bin": async (a: A, p: Payload) => {
        const { page, pageSize, offset } = pageParams(p, 20, 50);
        const { rows, days } = await binFor(dealersFor(a, p));
        const inBin = rows.flatMap((r) => (r.deleted_at ? [{ ...r, deleted_at: r.deleted_at }] : [])).sort((x, y) => Date.parse(y.deleted_at) - Date.parse(x.deleted_at));
        const shown = inBin.slice(offset, offset + pageSize);
        const [entries, people] = await Promise.all([
          repo.auditEntries(shown.map((r) => r.upto)).then((list) => historyRows(list)),
          repo.accountNames([...new Set(shown.flatMap((r) => (r.deleted_by ? [r.deleted_by] : [])))]).catch((): Record<string, string> => ({})),
        ]);
        return {
          page, pageSize, total: inBin.length, days,
          rows: shown.flatMap((r) => {
            const entry = entries.find((e) => e.id === r.upto);
            return entry ? [{ ...entry, deletedAt: r.deleted_at, deletedBy: people[r.deleted_by ?? ""] ?? null, goneAt: new Date(Date.parse(r.deleted_at) + days * DAY_MS).toISOString() }] : [];
          }),
        };
      },

      "products.binDays": async (_a: A, p: Payload) => {
        const days = reqInt(p, "days", 1, 365, "Days");
        await repo.setProductBinDays(days);
        return { days };
      },

      /** For the warning before archiving. Null when Odoo could not say. */
      "products.openOrders": async (a: A, p: Payload) => {
        const row = await mustRequest(a, p);
        return { count: row.odoo_template_id ? await odoo.openOrderCount(row.odoo_template_id).catch(() => null) : 0 };
      },

      /** Takes an approved product off the website. Orders already placed carry on. */
      "products.archive": async (a: A, p: Payload) => {
        const row = await mustRequest(a, p);
        if (row.status !== "approved" || !row.odoo_template_id) throw new DealerError("CONFLICT", "Only an approved product can be archived");
        const note = optStr(p, "note", 1000, "Reason");
        if (!note && !row.removal_reason) throw new DealerError("VALIDATION", "Tell the dealer why it is being removed");
        const templateId = row.odoo_template_id;
        await inOdoo(a, row, "archive", async () => {
          // Already deleted in Odoo: there is nothing left to archive, only our own record.
          if ((await odoo.productStates([templateId])).has(templateId)) await odoo.setProductState(templateId, { active: false, published: false });
        });
        const updated = await repo.updateProductRequestIf(row.id, { status: "approved", updatedAt: row.updated_at }, { status: "archived", published: false, admin_note: note, removal_reason: null });
        if (!updated) throw new DealerError("CONFLICT", CHANGED);
        await announce(a, updated, "product.archived", { name: row.name, note, dealerAsked: row.removal_reason }, "removed from Delite");
        return { request: adminView(updated, await urlsFor([updated])) };
      },

      /** Also brings back one that somebody archived in Odoo itself. Hidden unless the admin chooses to show it. */
      "products.unarchive": async (a: A, p: Payload) => {
        const row = await mustRequest(a, p);
        if ((row.status !== "archived" && row.status !== "approved") || !row.odoo_template_id) throw new DealerError("CONFLICT", "Only an archived product can be brought back");
        const templateId = row.odoo_template_id;
        const publish = optBool(p, "publish") === true;
        await inOdoo(a, row, "unarchive", async () => {
          const state = (await odoo.productStates([templateId])).get(templateId);
          if (!state) throw new DealerError("CONFLICT", "This product was deleted in Odoo, so it can't be brought back. The dealer can send it again");
          if (row.status === "approved" && state.active) throw new DealerError("CONFLICT", "This product is not archived");
          await odoo.setProductState(templateId, { active: true, published: publish });
        });
        const updated = await repo.updateProductRequestIf(row.id, { status: row.status, updatedAt: row.updated_at }, { status: "approved", published: publish, admin_note: null, removal_reason: null });
        if (!updated) throw new DealerError("CONFLICT", CHANGED);
        await announce(a, updated, "product.unarchived", { name: row.name, published: publish }, "brought back on Delite");
        return { request: adminView(updated, await urlsFor([updated])) };
      },

      /** The one-click switch between live and hidden. The product stays active in Odoo either way. */
      "products.setVisible": async (a: A, p: Payload) => {
        const row = await mustRequest(a, p);
        const visible = optBool(p, "visible");
        if (visible === undefined) throw new DealerError("VALIDATION", "Choose show or hide");
        if (row.status !== "approved" || !row.odoo_template_id) throw new DealerError("CONFLICT", "Only an approved product can be shown or hidden");
        const templateId = row.odoo_template_id;
        await inOdoo(a, row, visible ? "show" : "hide", async () => {
          const state = (await odoo.productStates([templateId])).get(templateId);
          if (!state) throw new DealerError("CONFLICT", "This product was deleted in Odoo");
          if (!state.active) throw new DealerError("CONFLICT", "This product is archived in Odoo. Unarchive it first");
          await odoo.setProductState(templateId, { active: true, published: visible });
        });
        const updated = await repo.updateProductRequestIf(row.id, { status: "approved", updatedAt: row.updated_at }, { published: visible });
        if (!updated) throw new DealerError("CONFLICT", CHANGED);
        await announce(a, updated, visible ? "product.shown" : "product.hidden", { name: row.name }, null);
        return { request: adminView(updated, await urlsFor([updated]), new Map([[templateId, visible ? "live" : "hidden"]])) };
      },

      /** Says no to a dealer who asked for removal. */
      "products.keep": async (a: A, p: Payload) => {
        const row = await mustRequest(a, p);
        const note = reqStr(p, "note", 1000, "Reason");
        if (row.status !== "approved" || !row.removal_reason) throw new DealerError("CONFLICT", "The dealer is not asking to remove this product");
        const updated = await repo.updateProductRequestIf(row.id, { status: "approved", updatedAt: row.updated_at }, { removal_reason: null, admin_note: note });
        if (!updated) throw new DealerError("CONFLICT", CHANGED);
        await announce(a, updated, "product.kept", { name: row.name, note }, "kept on Delite");
        return { request: adminView(updated, await urlsFor([updated])) };
      },

      "products.requestChanges": (a: A, p: Payload) => decide(a, p, "changes_needed"),
      "products.reject": (a: A, p: Payload) => decide(a, p, "rejected"),

      /** The one step that writes to Odoo. The request is claimed first, so two admins can't create it twice. */
      "products.approve": async (a: A, p: Payload) => {
        const row = await mustRequest(a, p);
        const stuck = row.status === "publishing" && ctx.now().getTime() - Date.parse(row.updated_at) > STALE_PUBLISH_MS;
        if (row.status === "publishing" && !stuck) throw new DealerError("CONFLICT", "This product is being created in Odoo right now. Refresh in a minute");
        if (row.status !== "pending" && !stuck) throw new DealerError("CONFLICT", "Only a request that is waiting can be approved");
        // The admin must be approving exactly what they saw.
        if (reqStr(p, "updatedAt", 60, "Version") !== row.updated_at) throw new DealerError("CONFLICT", CHANGED);
        const words = describe(p);
        const vehicle = vehicleOf(p);
        const sellingPricePaise = reqInt(p, "sellingPricePaise", 100, MAX_PRICE_PAISE, "Selling price");
        const brand = await category("brands", optInt(p, "brandId", 1, undefined, "Brand"));
        const type = await category("types", optInt(p, "typeId", 1, undefined, "Product type"));
        const publish = optBool(p, "publish") === true;
        const dealer = await ctx.mustDealer(row.dealer_id);

        const claimed = await repo.updateProductRequestIf(row.id, { status: row.status, updatedAt: row.updated_at }, {
          ...words, vehicle, status: "publishing", selling_price_paise: sellingPricePaise, last_error: null,
          brand_id: brand?.id ?? null, brand_name: brand?.name ?? row.brand_name, type_id: type?.id ?? null, type_name: type?.name ?? null,
        });
        if (!claimed) throw new DealerError("CONFLICT", CHANGED);

        let created: { templateId: number; photosFailed: number; published: boolean };
        try {
          const photos: string[] = [];
          for (const path of claimed.photos) photos.push(await photoStore().readBase64(path));
          created = await odoo.createProduct({
            reference: claimed.id,
            internalNote: `Offered by dealer ${dealer.display_name} (${dealer.dealer_code}), request ${numberOf(claimed)}. Dealer price Rs ${(claimed.dealer_price_paise / 100).toFixed(2)}, GST ${claimed.gst_rate}%, quantity ${claimed.quantity}.`,
            name: claimed.name,
            description: claimed.fits ? `${claimed.description}\n\nFits: ${claimed.fits}` : claimed.description,
            sellingPricePaise,
            sku: claimed.sku,
            barcode: claimed.barcode,
            hsnCode: claimed.hsn_code,
            weightGrams: claimed.weight_grams,
            vehicle,
            categoryIds: [brand?.id, type?.id].filter((x): x is number => x !== undefined),
            photos,
            publish,
          });
        } catch (err) {
          const message = (err instanceof Error ? err.message : "Unknown error").slice(0, 300);
          await repo.updateProductRequestIf(claimed.id, { status: "publishing", updatedAt: claimed.updated_at }, { status: "pending", last_error: message });
          await refused(a, claimed, "approve", message);
          throw new DealerError("ODOO_UNAVAILABLE", `Odoo did not accept this product, so it is still waiting. ${message}`);
        }

        const done = await repo.updateProductRequestIf(claimed.id, { status: "publishing", updatedAt: claimed.updated_at }, { status: "approved", odoo_template_id: created.templateId, published: created.published, admin_note: null });
        if (!done) throw new DealerError("CONFLICT", CHANGED);
        await announce(a, done, "product.approved", { name: done.name, ...(done.name !== row.name ? { nameWas: row.name } : {}), dealerPricePaise: done.dealer_price_paise, sellingPricePaise, published: created.published, odooTemplateId: created.templateId }, "approved");
        return { request: adminView(done, await urlsFor([done])), photosFailed: created.photosFailed };
      },
    },
  };
}
