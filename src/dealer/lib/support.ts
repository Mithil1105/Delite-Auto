// Labels and shapes for dealer support requests, shared by the dealer and admin screens.
import type { SupportCategory, SupportPriority, SupportStatus } from "../../../supabase/functions/_shared/dealer/types";

export type { SupportCategory, SupportPriority, SupportStatus };

export interface SupportRequest {
  id: string;
  number: string;
  category: SupportCategory;
  priority: SupportPriority;
  subject: string;
  description: string;
  orderNumber: string | null;
  contact: string;
  status: SupportStatus;
  reply: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  order: "Problem with an order",
  delivery: "Delivery or shipping",
  product: "Damaged or wrong product",
  pricing: "Pricing",
  payment: "Payment or invoice",
  account: "Account or sign-in",
  other: "Something else",
};

export const SUPPORT_PRIORITY: Record<SupportPriority, { label: string; hint: string; badge: string }> = {
  low: { label: "Low", hint: "A question, no rush", badge: "bg-steel-100 text-steel-700" },
  normal: { label: "Normal", hint: "Needs attention soon", badge: "bg-sky-100 text-sky-800" },
  high: { label: "High", hint: "Affecting my business", badge: "bg-orange-100 text-orange-800" },
  urgent: { label: "Urgent", hint: "I'm blocked right now", badge: "bg-sale/10 text-sale" },
};

export const SUPPORT_STATUS: Record<SupportStatus, { label: string; badge: string }> = {
  open: { label: "Received", badge: "bg-amber-100 text-amber-800" },
  in_progress: { label: "In progress", badge: "bg-sky-100 text-sky-800" },
  resolved: { label: "Resolved", badge: "bg-emerald-100 text-emerald-800" },
};
