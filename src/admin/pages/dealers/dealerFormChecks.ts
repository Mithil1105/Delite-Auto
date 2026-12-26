import { EMAIL_RE, optGstin, optPhone } from "../../../../supabase/functions/_shared/dealer/payload";
import { isReservedSlug, PORTAL_SLUG_RE } from "../../../../supabase/functions/_shared/dealer/portalAddress";
import type { DealerFormValues } from "./DealerForm";

/** Input id -> what is wrong with it. Keys are added in the order the fields appear on screen. */
export type FieldProblems = Record<string, string>;

/** The same rules the server applies, so a mistake can be pointed at before anything is sent. */
export function checkDealerForm(v: DealerFormValues): FieldProblems {
  const out: FieldProblems = {};
  const fromServerRule = (id: string, rule: () => unknown) => {
    try {
      rule();
    } catch (err) {
      out[id] = (err as Error).message;
    }
  };
  const email = (id: string, value: string) => {
    if (value.trim() && !EMAIL_RE.test(value.trim())) out[id] = "Enter a valid email address, like name@company.com";
  };
  const pin = (id: string, value: string | undefined) => {
    if (value?.trim() && !/^\d{6}$/.test(value.trim())) out[id] = "PIN code must be 6 digits";
  };

  if (!v.displayName.trim()) out["df-display"] = "Enter the display name";
  if (!v.legalName.trim()) out["df-legal"] = "Enter the legal business name";
  if (!v.contactEmail.trim()) out["df-email"] = "Enter the sign-in email";
  else email("df-email", v.contactEmail);
  fromServerRule("df-phone", () => optPhone({ phone: v.contactPhone.trim() }, "phone"));
  fromServerRule("df-gstin", () => optGstin({ gstin: v.gstin.trim() }, "gstin"));
  pin("billing-address-p", v.billingAddress.pincode);
  pin("shipping-address-p", v.shippingAddress.pincode);
  if (v.portalSlug && !PORTAL_SLUG_RE.test(v.portalSlug)) out["df-slug"] = "Use 3–30 letters, numbers or hyphens, not starting or ending with a hyphen";
  else if (isReservedSlug(v.portalSlug)) out["df-slug"] = "This name is used by the portal itself. Choose another";
  if (v.shippingPolicy === "flat" && !(Number(v.flatShippingRupees) > 0 && Number(v.flatShippingRupees) <= 100_000)) out["df-flat"] = "Enter an amount from 1 to 1,00,000";
  if (v.creditLimitRupees.trim() && !(Number(v.creditLimitRupees) > 0 && Number(v.creditLimitRupees) <= 1_000_000_000)) out["df-credit"] = "Enter an amount above 0, or leave it empty";
  email("df-semail", v.supportEmail);
  fromServerRule("df-sphone", () => optPhone({ phone: v.supportPhone.trim() }, "phone"));
  return out;
}

const SERVER_FIELDS: [RegExp, string][] = [
  [/portal address/i, "df-slug"],
  [/GSTIN/, "df-gstin"],
  [/support email/i, "df-semail"],
  [/sign-in email|email.*already|already.*email/i, "df-email"],
  [/billing address: PIN/i, "billing-address-p"],
  [/shipping address: PIN/i, "shipping-address-p"],
  [/flat shipping/i, "df-flat"],
  [/credit limit/i, "df-credit"],
  [/legal business name/i, "df-legal"],
  [/display name/i, "df-display"],
];

/** Which field a server refusal is about, when it can be told (e.g. a portal address already taken). */
export function fieldForServerError(message: string): string | null {
  return SERVER_FIELDS.find(([pattern]) => pattern.test(message))?.[1] ?? null;
}
