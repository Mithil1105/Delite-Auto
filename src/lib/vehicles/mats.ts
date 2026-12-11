/**
 * Which listed products are car mats, for the "Shop carpets" button. Odoo has a "Car mats" category,
 * but many car mats are not in it, so product names are read as well.
 * See Documentations MD/vehicle-finder.md.
 */
import { detectVehicles, type VehicleProduct } from "./match";

/** Odoo's "Car mats" website category. */
export const CAR_MATS_CATEGORY = 59;

const MAT = /\b(?:mat|mats|matts|flooring|florring)\b/i;
const NOT_A_FLOOR_MAT = /\b(?:desk|dash\w*)\b/i;
const TWO_WHEELER = /\b(?:bikes?|scooters?|two[- ]wheelers?)\b/i;

export function isCarMat(product: VehicleProduct): boolean {
  // Bracketed text is a brand or code here: "( 4N MATS )" is also on neck pillows.
  const name = product.name.replace(/\([^)]*\)/g, " ");
  if (!MAT.test(name) || NOT_A_FLOOR_MAT.test(name) || TWO_WHEELER.test(product.name)) return false;
  const vehicles = detectVehicles(product.name, product.types);
  return vehicles.length === 0 || vehicles.some((v) => v.type === "Car");
}
