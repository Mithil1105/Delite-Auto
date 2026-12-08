# Dealer product page: Request now

## Metadata

| Field          | Value                                     |
|----------------|-------------------------------------------|
| Feature name   | Request now (product enquiry)             |
| File           | `Documentations MD/dealer-request-now.md` |
| Branch         | main (not pushed)                         |
| Owner          | Jay                                       |
| Status         | Done (local only)                         |
| Created        | 2026-12-08                                |
| Last updated   | 2026-12-08                                |

## Summary

Next to **Add to cart**, a **Request now** button sends Delite an enquiry about the product, with a
quantity and an optional message. No order is placed and the cart is not touched.

## Why

Requested by the user: a second button with a different role from Add to cart. The user chose
"send an enquiry" over placing an order directly or asking for a price.

## Scope

Included: the dealer's product page. It also shows when the product can't be added to the cart
(no price, unavailable). Not included: catalogue cards, price negotiation, a separate admin queue.

## Implementation notes

- `src/dealer/components/RequestNow.tsx`: button and form.
- `src/dealer/pages/ProductDetail.tsx`: places it in `DetailPanel`.
- The buttons follow the website's product page: pill quantity stepper, full-width dark **Add to Cart**,
  full-width gold **Request Now** (`btn-pill-dark` / `btn-pill-gold`), so they don't use the dealer's accent colour.
- It reuses the existing support requests (`support.create`), so no server or database change.
  The request is category "Something else", priority Normal, subject `Request: <product>`, and the
  description lists product, SKU, option, quantity and message.
- Delite answers it on the admin dealer support requests page; the dealer reads the reply on Support.

## Interfaces / data

No new API. The server's limit of 20 unresolved requests per dealer applies to enquiries too.

## Dependencies

[dealer support requests](dealer-portal.md).

## Testing / verification

- `src/dealer/components/RequestNow.test.tsx` (2 tests); dealer front-end tests 23/23; `tsc -b` clean.
- Button and form checked with sample data at desktop and phone width. Not sent from a real dealer sign-in.

## Known issues / follow-ups

The website is not published yet. Enquiries are not labelled apart from other support requests,
except by their "Request:" subject.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Buttons restyled to match the website product page |
