// What each "Sign in with" choice accepts. The server is still the judge; this stops a wrong kind of value
// (an email in the mobile box, a number in the email box) before it is sent.

/** Keeps only what a phone number can contain, so letters and "@" cannot be typed or pasted in. */
export const cleanMobileInput = (value: string): string => value.replace(/[^\d\s()+-]/g, "");

/** Same forms the server accepts: "98765 43210", "09876543210", "+91 98765-43210", or "+" and another country's number. */
export function mobileProblem(value: string): string | null {
  const raw = value.trim().replace(/[\s()-]/g, "");
  if (!raw) return "Enter your mobile number.";
  const ok = /^\+[1-9]\d{7,14}$/.test(raw) ? !raw.startsWith("+91") || /^\+91[6-9]\d{9}$/.test(raw) : /^(?:91|0)?[6-9]\d{9}$/.test(raw);
  return ok ? null : "Enter a valid 10-digit mobile number, for example 98765 43210.";
}

export function emailProblem(value: string): string | null {
  const v = value.trim();
  if (!v) return "Enter your email address.";
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : "Enter a valid email address, for example you@business.com.";
}
