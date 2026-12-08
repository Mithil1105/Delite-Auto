# Dealer cart drawer (the website's cart in the dealer portal)

## Metadata

| Field          | Value                                                          |
|----------------|----------------------------------------------------------------|
| Feature name   | Website add-to-cart experience in the dealer portal            |
| File           | `Documentations MD/dealer-cart-drawer.md`                      |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking`       |
| Owner          | Jay                                                            |
| Status         | Done locally; not committed, website not published             |
| Created        | 2026-12-08                                                     |
| Last updated   | 2026-12-08                                                     |

## Summary

The dealer portal now uses the public website's own add-to-cart code: the "Add to Cart" button on
product cards, the product image flying into the header cart, the slide-in "Your Cart" drawer, and
the "Added" bubble on phones. It runs on the dealer's server cart, with dealer prices.

## Why

The user asked for the main website's cart in the dealer portal "with exact same things", and to take
it from the website code rather than build a look-alike. See `responsive-cart-drawer.md` for how the
website version behaves.

## Scope

Included: card button, fly-to-cart, header cart button, drawer, phone feedback, product page "Add to
cart" going through the same path, cart and checkout pages staying in step with the drawer.

Not included: the drawer's "You Might Also Need" rail (it shows public catalogue products at public
prices), wishlist, ratings, and any server change.

## Implementation notes

The website components were made independent of the website's own cart so both apps can use them.
The website behaves as before.

- `src/context/cartView.ts` — new. The cart types, the 700px breakpoint and the small `CartView`
  interface the cart UI reads. It imports nothing from the website's auth or analytics.
- `src/context/CartContext.tsx` — also provides `CartView`.
- `src/components/cart/CartDrawer.tsx`, `CartDrawerItem.tsx`, `CartDrawerSummary.tsx` — host-specific
  parts (checkout, recommendations, product links, price format, empty text, summary note) are props
  with website defaults.
- `src/components/cart/WebsiteCartDrawer.tsx` — new. The drawer with Odoo checkout and
  recommendations, mounted by `Layout.tsx`.
- `src/components/cart/CartButton.tsx` — new, moved out of `Header.tsx`. Used by both headers.
- `src/components/product/AddToCartButton.tsx` — new, moved out of `ProductCard.tsx`. Confirms on
  the click.
- `src/i18n/LanguageContext.tsx` — optional `fixed` language; the dealer portal is English only.
- `src/dealer/cart/DealerCartProvider.tsx` — the dealer's cart behind the same interface. Adds and
  quantity changes show on screen at once (optimistic); writes are then sent one at a time and the
  server's answer settles them. A new line is drawn from the catalogue data until the server returns
  it. If the server refuses, the line is taken back and the drawer and card say why.
- `src/dealer/cart/cartActions.ts` — `useDealerCart`, `quickAddQuantity`, line issue texts, and
  `loadCart()`, which reads the cart only after saves in flight. The cart and checkout pages use it,
  so opening them right after a click still shows that click.
- `src/dealer/lib/dealerApi.ts` — `onCartQuote`: every cart answer reaches the drawer, badge and the
  cart/checkout pages.
- `src/dealer/DealerShell.tsx`, `pages/Catalog.tsx`, `pages/ProductDetail.tsx`, `pages/Cart.tsx`.

How the dealer version differs, on purpose:

| Website | Dealer portal |
|---------|---------------|
| One click adds 1 | First click adds the minimum order quantity (shown on the card), then 1 more each time |
| Minus at 1 removes the line | Same, but minus stops at a minimum above 1 |
| Brand above the name | SKU above the name |
| Checkout goes to Odoo | Checkout opens the portal's `/checkout` (or `/cart` if prices or items need attention) |
| Drawer opens right after the click | Same; the server save follows in the background |
| Several variants: "Select Options" | Same |

The header badge now counts units, as on the website (it counted lines before).

## Interfaces / data

- `CartDrawer` props: `checkout` (required), `recommendations`, `productPath`, `shopPath`,
  `formatPrice`, `emptyDescription`, `summaryNote`, `loading`, `notice`.
- `onCartQuote(listener)` from `dealer/lib/dealerApi`; `null` means an order emptied the cart.
- `useDealerCart()` returns a promise of the saved quantity; it rejects if the server refuses.

## Dependencies

None new. No database or Edge Function change.

## Testing / verification

- `npx vitest run src/dealer/cart` — add, drawer shown before the server answers, clicks made while
  saving, badge, quantity change, remove, rollback on refusal, checkout route, quantity rules.
- `npx vitest run` — all pass except the 3 older failures in `src/lib/odooCheckoutHandoff.test.ts`.
- `npx tsc -b` and `npm run build` pass.
- Browser, on a temporary page with a stubbed server (since removed): card button and drawer at
  desktop width; flying image, "Added" bubble and badge at phone width.
- Browser, website `/shop`: Add to Cart still opens the drawer with the item.
- Browser, stubbed server taking 3 s per call: the drawer showed the item 40 ms after the click (no
  product image to fly in that test; with one, the drawer waits for the flight as the website does).
- Not checked: a real signed-in dealer session.

## Known issues / follow-ups

- The save itself still takes two server calls (read the cart, then set the quantity). It runs in the
  background; closing the tab within those seconds can lose the last add.
- On the product page the message reads "Added to your cart" at once and gains the quantity when the
  save returns.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Add to Cart no longer waits for the server: item and drawer show on the click |
