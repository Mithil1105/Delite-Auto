# Server-side search

## Metadata

| Field          | Value |
|----------------|-------|
| Feature name   | Server-side search |
| File           | `Documentations MD/server-side-search.md` |
| Branch         | main |
| Owner          | Jay |
| Status         | Done (functions deployed; website changes local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-26 |

## Summary

Search ignores case, finds every typed word in any order, and is done by the server.

## Why

Owner request (2026-12-08): the search bar should not be case sensitive, should return what was
searched for, and should run on the server. Product search matched the whole phrase only, so
"cover seat" did not find "ACTIVA SEAT COVER", and variant SKUs were not searched.

## Scope

Included: storefront shop, admin product browser and pickers, dealer catalogue, admin dealer
price grid and product picker, "Preview as dealer", media library and media picker, orders.
Already server side and unchanged: dealers list, payments, reviews, activity logs.
Still filtered in the browser (small, fully loaded lists): category and brand pickers, FAQ,
analytics product table. Not included: typo tolerance or relevance ranking.
Since 2026-12-26 the search bar's suggestions are searched in the browser with this same rule: [search-speed.md](search-speed.md).

## Implementation notes

- File: `supabase/functions/_shared/search.ts` — `searchWords` / `matchesSearch`, at most 6 words.
- File: `supabase/functions/_shared/odoo/catalog.ts` — `buildCatalogDomain` requires every word
  in the name, product SKU or a variant SKU (`ilike`).
- File: `supabase/functions/_shared/dealer/engine.ts` — admin price grid uses `matchesSearch`.
- File: `src/dealer/pages/Catalog.tsx` — searches 400 ms after typing stops; Enter still works.
- File: `src/admin/pages/dealers/DealerPreview.tsx` — search now calls `preview.catalog` with `q`
  (first 48 matches).
- File: `src/lib/search.ts` — `filterWords` for direct database queries (orders, media).

## Interfaces / data

No new endpoints or parameters.

## Dependencies

N/A.

## Testing / verification

- `search.test.ts`; `tsc -b` passes; `vitest run supabase/functions/_shared src`: 330 pass,
  3 older checkout handoff tests fail.
- Deployed `catalog-products`, `admin-dealers`, `dealer-portal`.
- Live: "seat cover" and "COVER seat" both return 30 products; "grass" and "GRASS" both 7;
  a nonsense word returns 0. The shop page shows the same results in the preview.
- Not verified: signed-in dealer and admin screens; a live SKU search (sampled products had none).

## Known issues / follow-ups

- A word is matched as typed: "covers" does not find "cover".

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-26 | Claude | Linked the browser search of the suggestions. |
