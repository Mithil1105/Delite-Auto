// Mobile-number sign-in without an SMS service: the server looks the number up and signs in with that
// account's email. Someone with no email gets a placeholder address that can never receive mail.

export const MOBILE_LOGIN_DOMAIN = "mobile.deliteauto.invalid";
export const mobileLoginEmail = (phone: string): string => `${phone.slice(1)}@${MOBILE_LOGIN_DOMAIN}`;
export const isMobileLoginEmail = (email: string): boolean => email.toLowerCase().endsWith(`@${MOBILE_LOGIN_DOMAIN}`);

/** "98765 43210", "09876543210", "+91 98765-43210" -> "+919876543210". Other countries need the "+". */
export function normalizeMobile(input: string): string | null {
  const raw = input.trim().replace(/[\s()-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(raw)) return raw.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(raw) ? null : raw;
  const indian = /^(?:91|0)?([6-9]\d{9})$/.exec(raw);
  return indian ? `+91${indian[1]}` : null;
}
