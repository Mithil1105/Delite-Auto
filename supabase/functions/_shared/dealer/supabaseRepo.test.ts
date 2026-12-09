// The Postgres layer's reads and batch save, against a pretend database that, like Supabase, never
// returns more than its "Max rows" setting per request. (`.limit(5000)` used to be silently cut to 1,000.)

import { describe, expect, it } from "vitest";
import { SupabaseDealerRepo } from "./supabaseRepo.ts";

function fakeDb(rows: { id: number }[], maxRows = 1000) {
  const requests: { from: number; to: number; counted: boolean }[] = [];
  const rpcCalls: { name: string; args: any }[] = [];
  const db = {
    from() {
      let range: [number, number] = [0, maxRows - 1];
      let counted = false;
      const q: any = {
        select: (_cols: string, opts?: { count?: string }) => ((counted = opts?.count === "exact"), q),
        eq: () => q,
        in: () => q,
        order: () => q,
        range: (from: number, to: number) => ((range = [from, to]), q),
        then: (resolve: (v: unknown) => unknown) => {
          requests.push({ from: range[0], to: range[1], counted });
          const slice = rows.slice(range[0], Math.min(range[1] + 1, range[0] + maxRows));
          return Promise.resolve({ data: slice, count: counted ? rows.length : null, error: null }).then(resolve);
        },
      };
      return q;
    },
    rpc: (name: string, args: unknown) => {
      rpcCalls.push({ name, args });
      return Promise.resolve({ data: [{ id: "r1", variantId: 7, minQty: 1 }], error: null });
    },
  };
  return { db, requests, rpcCalls };
}
const make = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
const repoOver = (rows: { id: number }[], maxRows?: number) => {
  const fake = fakeDb(rows, maxRows);
  return { repo: new SupabaseDealerRepo(fake.db as never), ...fake };
};

describe("reading every row", () => {
  it("returns a small list in one request", async () => {
    const { repo, requests } = repoOver(make(422));
    expect(await repo.listAccess("d")).toHaveLength(422);
    expect(requests).toHaveLength(1);
  });

  it("returns more than the server's 1,000-row cap, page by page and in order", async () => {
    const { repo, requests } = repoOver(make(2500));
    const rows = (await repo.listRules("d")) as unknown as { id: number }[];
    expect(rows).toHaveLength(2500);
    expect(rows.map((r) => r.id)).toEqual(make(2500).map((r) => r.id));
    expect(requests).toHaveLength(3);
    expect(requests.filter((r) => r.counted)).toHaveLength(1);
  });

  it("still returns everything if the project's cap is lower than a page", async () => {
    const { repo } = repoOver(make(1200), 500);
    expect(await repo.listAccess("d")).toHaveLength(1200);
  });

  it("handles an empty list", async () => {
    const { repo, requests } = repoOver([]);
    expect(await repo.listAccess("d")).toEqual([]);
    expect(requests).toHaveLength(1);
  });
});

describe("batch save", () => {
  it("is one database call with the whole batch", async () => {
    const { repo, rpcCalls } = repoOver([]);
    const saved = await repo.saveDraftBatch("dealer-1", {
      access: [{ dealer_id: "dealer-1", odoo_template_id: 1, odoo_variant_id: 7, sku: "A", product_name: "A", is_visible: true, is_orderable: true, minimum_quantity: 2, quantity_multiple: 1, featured_rank: null, updated_by: null }],
      drafts: [{ dealer_id: "dealer-1", odoo_variant_id: 7, min_quantity: 1, unit_price_paise: 12300, currency: "INR", tax_basis: "exclusive", starts_at: null, ends_at: null, status: "draft", deal_note: "CSV import", created_by: null }],
    });
    expect(saved).toEqual([{ id: "r1", variantId: 7, minQty: 1 }]);
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].name).toBe("dealer_save_draft_batch");
    expect(rpcCalls[0].args.p_dealer_id).toBe("dealer-1");
    expect(rpcCalls[0].args.p_access[0]).toMatchObject({ odoo_variant_id: 7, minimum_quantity: 2 });
    expect(rpcCalls[0].args.p_drafts[0]).toMatchObject({ odoo_variant_id: 7, min_quantity: 1, unit_price_paise: 12300, tax_basis: "exclusive" });
  });

  it("does nothing for an empty batch", async () => {
    const { repo, rpcCalls } = repoOver([]);
    expect(await repo.saveDraftBatch("dealer-1", { access: [], drafts: [] })).toEqual([]);
    expect(rpcCalls).toHaveLength(0);
  });
});
