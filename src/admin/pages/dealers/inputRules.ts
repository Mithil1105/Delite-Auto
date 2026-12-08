import type { ChangeEvent } from "react";

/** What each kind of box accepts. Anything else is dropped as it is typed or pasted. */
export const accept = {
  /** Business names, addresses, payment terms: everything except code-like symbols. */
  free: (v: string) => v.replace(/[<>{}|\\^~`]/g, ""),
  /** A person: letters of any language, spaces, dot, apostrophe, hyphen. */
  person: (v: string) => v.replace(/[^\p{L}\p{M} .'-]/gu, ""),
  /** City and state. */
  place: (v: string) => v.replace(/[^\p{L}\p{M} .'()&-]/gu, ""),
  phone: (v: string) => v.replace(/[^\d+() -]/g, ""),
  email: (v: string) => v.replace(/\s/g, ""),
  gstin: (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, ""),
  digits: (v: string) => v.replace(/\D/g, ""),
};

export type Rule = (value: string) => string;

/** The accepted part of what is in the box, keeping the cursor where the person was typing. */
export function accepted(e: ChangeEvent<HTMLInputElement>, rule: Rule): string {
  const input = e.target;
  const next = rule(input.value);
  if (next !== input.value) {
    // Email inputs have no cursor API.
    const caret = input.type === "email" ? null : rule(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
    input.value = next;
    if (caret !== null) input.setSelectionRange(caret, caret);
  }
  return next;
}
