import { buildOdooHandoffUrl, HandoffValidationError } from "../../lib/odooCheckoutHandoff";
import type { CartLine } from "../../context/cartView";
import { CartDrawer } from "./CartDrawer";
import { CartRecommendations } from "./CartRecommendations";

/** Checkout hands the cart off to Odoo's own native checkout (Documentations MD/odoo-native-checkout.md). */
async function startOdooCheckout(lines: CartLine[], closeDrawer: () => void) {
  try {
    const url = await buildOdooHandoffUrl(lines);
    closeDrawer();
    window.location.assign(url);
  } catch (err) {
    throw new Error(err instanceof HandoffValidationError ? err.message : "We couldn't start checkout — please try again.");
  }
}

/** The shared cart drawer as the public website uses it: recommendations and Odoo checkout. */
export function WebsiteCartDrawer() {
  return <CartDrawer checkout={startOdooCheckout} recommendations={<CartRecommendations />} />;
}
