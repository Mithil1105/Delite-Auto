// What a customer may send when asking about a service. Pure, so it is tested without Deno.
import { normalizeMobile } from "../dealer/mobile.ts";

export interface Enquiry {
  serviceId: string;
  option: string | null;
  name: string;
  phone: string;
  email: string | null;
  vehicle: string | null;
  message: string | null;
}

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max + 1) : "");

export function readEnquiry(body: Record<string, unknown>): { enquiry: Enquiry } | { error: string } {
  const serviceId = text(body.serviceId, 36);
  const name = text(body.name, 100);
  const email = text(body.email, 200);
  const vehicle = text(body.vehicle, 100);
  const message = text(body.message, 2000);
  const phone = normalizeMobile(text(body.phone, 30));
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(serviceId)) return { error: "This service is no longer available" };
  if (!name) return { error: "Enter your name" };
  if (!phone) return { error: "Enter a valid mobile number" };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "Enter a valid email address" };
  if (name.length > 100 || email.length > 200 || vehicle.length > 100 || message.length > 2000) return { error: "That text is too long" };
  return { enquiry: { serviceId, option: text(body.option, 100) || null, name, phone, email: email || null, vehicle: vehicle || null, message: message || null } };
}

/** The choice must be one the service offers; a service with choices needs one. */
export function optionProblem(option: string | null, offered: string[]): string | null {
  if (offered.length === 0) return option ? "This choice is no longer available" : null;
  if (!option) return "Choose an option";
  return offered.includes(option) ? null : "This choice is no longer available";
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function enquiryEmail(serviceName: string, e: Enquiry): string {
  const rows: [string, string | null][] = [["Service", serviceName], ["Option", e.option], ["Name", e.name], ["Mobile", e.phone], ["Email", e.email], ["Vehicle", e.vehicle], ["Message", e.message]];
  return `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#111"><p style="font-weight:600">New service enquiry</p>${rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<p style="margin:4px 0;white-space:pre-wrap"><strong>${k}:</strong> ${escapeHtml(v!)}</p>`)
    .join("")}<p><a href="https://www.deliteauto.com/admin/service-enquiries">Open in admin</a></p></div>`;
}
