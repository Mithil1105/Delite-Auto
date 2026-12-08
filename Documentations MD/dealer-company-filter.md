# Dealer catalogue: filter by company

## Metadata

| Field          | Value                                        |
|----------------|----------------------------------------------|
| Feature name   | Dealer catalogue company filter              |
| File           | `Documentations MD/dealer-company-filter.md` |
| Branch         | main (not pushed)                            |
| Owner          | Jay                                          |
| Status         | Done (server live, website not published)    |
| Created        | 2026-12-08                                   |
| Last updated   | 2026-12-08                                   |

## Summary

"My catalogue" in the dealer portal has a **Company** filter row, separate from a **Category** row.
The two combine, and also combine with the search box.

## Why

Requested by the user. Companies (4N, MOCO) and product types (CAR MATS) were mixed in one row of chips.

## Scope

Included: the dealer's catalogue page and the two server actions behind it.
Not included: a company filter on other pages. A company is only an Odoo brand category: a company
written only in a product's title is not detected (the admin "Add products" picker does read titles).

## Implementation notes

- `supabase/functions/_shared/dealer/odooPort.ts`: `templateCategories` flags brand categories with
  `company: true` using `classifyCategoryId` (`_shared/odoo/catalog.ts`).
- `supabase/functions/_shared/dealer/engine.ts`: `catalog.list` accepts `companyId`;
  `catalog.categories` accepts it too and then counts the other categories within that company.
  Companies are always listed with their full counts.
- `src/dealer/pages/Catalog.tsx`: `FilterRow` component; the company is kept in the URL (`?company=`).
  Changing company clears the category, which may not exist under the new company.
- `ports.ts`, `memory.ts`: the same flag on the port type and the in-memory fake.

## Interfaces / data

- `catalog.list` payload: new optional `companyId`.
- `catalog.categories` payload: new optional `companyId`; each entry gains `company: boolean`.
  Older clients ignore the flag and keep working.

## Dependencies

`BRAND_CATEGORY_IDS` must list a new brand's Odoo category, or it shows under "Category".

## Testing / verification

- New test in `engine.completion.test.ts`; dealer tests 167/167, `tsc -b` clean.
- Page checked with sample data at desktop and phone width. Not checked signed in as a real dealer.
- `dealer-portal` deployed on 2026-12-08.

## Known issues / follow-ups

The website with the new filter rows is not published yet.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
