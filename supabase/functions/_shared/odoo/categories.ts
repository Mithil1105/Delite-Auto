// Which Odoo website categories are vehicles, brands or others. Nothing here needs the server, so the website uses it too.

// ---------------------------------------------------------------------------------------------
// Classification config — Delite metadata layered on top of Odoo's flat product.public.category.
// NEVER written back to Odoo; names are always resolved live from Odoo, never duplicated here.
// ---------------------------------------------------------------------------------------------

/** CAR = category id 1, BIKE = category id 2 — confirmed via product.template.public_categ_ids on real products. */
export const VEHICLE_TYPE_CATEGORY_IDS: Record<"car" | "bike", number> = { car: 1, bike: 2 };

/**
 * Brand-named product.public.category ids. Finalized by running
 * supabase/functions/odoo-catalog-classify (2026-09-16) against ALL 37 real category records +
 * their real product.template membership counts — not a name guess. The 9 ids intentionally
 * excluded below (and why) are documented in OTHER_CATEGORY_IDS.
 */
export const BRAND_CATEGORY_IDS: readonly number[] = [
  23, // WHEELS EYE
  24, // WURTH
  25, // 4N
  28, // STELLAR
  29, // PRICOL
  30, // NAKAMICHI
  31, // GODREJ
  32, // MOCO
  33, // GALIO
  34, // ALP
  35, // QUBO
  38, // SONY
  39, // TORETO
  41, // UNO MINDA
  42, // DOLPHIN
  43, // VEDASHREE
  49, // LETSTEACK
  51, // HAMAAN
  52, // TORQ
  53, // NV TRACK
  54, // WAXPOL
  55, // GARWARE
  56, // PATHAK
  57, // M TEK
  58, // MOTOMAX
  60, // PV MAX
  61, // JVC
  62, // JBL
];

/** Confirmed NOT brands: promo groupings (11/12/13) and product-type tags (17/18/21/59), verified against real product co-occurrence (e.g. id 59 "CAR MATS" appears alongside 1 "CAR" and 25 "4N" on the same real product — a type tag, not a brand). */
export const OTHER_CATEGORY_IDS: readonly number[] = [11, 12, 13, 17, 18, 21, 59];

export type CategoryRole = "vehicle" | "brand" | "other";

export function classifyCategoryId(id: number): CategoryRole {
  if (id === VEHICLE_TYPE_CATEGORY_IDS.car || id === VEHICLE_TYPE_CATEGORY_IDS.bike) return "vehicle";
  if (BRAND_CATEGORY_IDS.includes(id)) return "brand";
  return "other";
}
