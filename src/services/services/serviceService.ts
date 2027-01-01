import { supabase } from "../../lib/supabaseClient";
import { cached } from "../../lib/swrCache";
import { slugify } from "../../lib/blog";
import { announcePublish } from "../cms/publishSignal";

/** Services the owner adds in Admin → Services. Shown on the website like products, but asked about instead of bought. */
export interface Service {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  /** null: "Price on enquiry". */
  price: number | null;
  /** The price is a starting price. */
  priceFrom: boolean;
  description: string;
  /** `marketing-media` storage paths. */
  images: string[];
  details: { label: string; value: string }[];
  optionsLabel: string | null;
  options: string[];
  visible: boolean;
}

export type ServiceInput = Omit<Service, "id" | "slug">;

const COLUMNS = "id, slug, name, category, price, price_from, description, images, details, options_label, options, visible";

interface Row {
  id: string; slug: string; name: string; category: string | null; price: number | string | null; price_from: boolean; description: string;
  images: string[]; details: unknown; options_label: string | null; options: string[]; visible: boolean;
}

function fromRow(r: Row): Service {
  const details = Array.isArray(r.details) ? (r.details as Partial<Service["details"][number]>[]) : [];
  return {
    id: r.id, slug: r.slug, name: r.name, category: r.category, price: r.price === null ? null : Number(r.price), priceFrom: r.price_from,
    description: r.description, images: r.images ?? [], optionsLabel: r.options_label, options: r.options ?? [], visible: r.visible,
    details: details.filter((d): d is Service["details"][number] => typeof d?.label === "string" && typeof d?.value === "string"),
  };
}

const failed = () => new Error("Couldn't load the services. Please try again");

async function read(onlyVisible: boolean): Promise<Service[]> {
  if (!supabase) return [];
  let query = supabase.from("services").select(COLUMNS).order("created_at", { ascending: false });
  if (onlyVisible) query = query.eq("visible", true);
  const { data, error } = await query;
  if (error) throw failed();
  return (data as unknown as Row[]).map(fromRow);
}

/** For the website. The `cms:` key means a save in admin refreshes pages that are already open. */
export const listServices = (): Promise<Service[]> => cached("cms:services", () => read(true), { freshMs: 30_000, maxAgeMs: 10 * 60_000 });

/** One service, straight from the database: a new one that is not in the remembered list, or a hidden one for an admin. */
export async function getService(by: { slug: string } | { id: string }): Promise<Service | null> {
  if (!supabase) return null;
  const [column, value] = "slug" in by ? ["slug", by.slug] : ["id", by.id];
  const { data, error } = await supabase.from("services").select(COLUMNS).eq(column, value).maybeSingle();
  if (error) throw failed();
  return data ? fromRow(data as unknown as Row) : null;
}

/** The number set in Admin → Services. Never remembered in the browser, so a change counts from the next page view. */
export async function getServiceWhatsApp(): Promise<string> {
  if (!supabase) throw new Error("Not connected");
  const { data, error } = await supabase.from("service_settings").select("whatsapp").single();
  if (error || !data) throw new Error("Couldn't load the WhatsApp number. Please try again");
  return data.whatsapp as string;
}

export interface EnquiryInput {
  serviceId: string;
  option?: string;
  name: string;
  phone: string;
  email?: string;
  vehicle?: string;
  message?: string;
  website?: string;
}

/** Resolves to null when it was sent, otherwise to the reason. */
export async function sendEnquiry(input: EnquiryInput): Promise<string | null> {
  const fallback = "Couldn't send your enquiry. Please try again";
  if (!supabase) return fallback;
  const { error } = await supabase.functions.invoke("service-enquiry", { body: input });
  if (!error) return null;
  try {
    const body = (await (error as { context?: Response }).context?.json()) as { error?: unknown; message?: unknown } | undefined;
    if (typeof body?.message === "string") return body.message;
    if (typeof body?.error === "string") return body.error;
  } catch {
    // No readable answer: offline, or the server is down.
  }
  return fallback;
}

// ---- admin ----

export const listAllServices = (): Promise<Service[]> => read(false);

export async function saveService(input: ServiceInput, id: string | null, userId: string): Promise<Service> {
  if (!supabase) throw new Error("Not connected");
  const row = {
    name: input.name, category: input.category, price: input.price, price_from: input.price !== null && input.priceFrom, description: input.description,
    images: input.images, details: input.details, options_label: input.optionsLabel, options: input.options, visible: input.visible,
  };
  // The address is made from the name once and then kept, so links that were shared keep working.
  const base = slugify(input.name) || "service";
  for (const slug of [base, `${base}-${Date.now().toString(36)}`]) {
    const { data, error } = await (id
      ? supabase.from("services").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id)
      : supabase.from("services").insert({ ...row, slug, created_by: userId })
    ).select(COLUMNS).single();
    if (data) {
      void announcePublish();
      return fromRow(data as unknown as Row);
    }
    if (id || error?.code !== "23505") break;
  }
  throw new Error("Couldn't save the service. Please try again");
}

export async function setServiceVisible(id: string, visible: boolean): Promise<void> {
  if (!supabase) throw new Error("Not connected");
  const { data, error } = await supabase.from("services").update({ visible, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) throw new Error("Couldn't change this service. Please try again");
  void announcePublish();
}

export async function deleteService(id: string): Promise<void> {
  if (!supabase) throw new Error("Not connected");
  const { data, error } = await supabase.from("services").delete().eq("id", id).select("id");
  if (error || !data?.length) throw new Error("Couldn't delete this service. Please try again");
  void announcePublish();
}

export async function saveServiceWhatsApp(whatsapp: string): Promise<void> {
  if (!supabase) throw new Error("Not connected");
  const { data, error } = await supabase.from("service_settings").update({ whatsapp, updated_at: new Date().toISOString() }).eq("id", true).select("whatsapp");
  if (error || !data?.length) throw new Error("Couldn't save the number. Please try again");
  void announcePublish();
}

export type EnquiryStatus = "new" | "in_progress" | "resolved" | "archived";
export interface ServiceEnquiry {
  id: string;
  service_name: string;
  option: string | null;
  name: string;
  phone: string;
  email: string | null;
  vehicle: string | null;
  message: string | null;
  status: EnquiryStatus;
  created_at: string;
}

export async function listEnquiries(status: EnquiryStatus | "all", page: number, size: number): Promise<{ rows: ServiceEnquiry[]; total: number }> {
  if (!supabase) return { rows: [], total: 0 };
  let query = supabase
    .from("service_enquiries")
    .select("id, service_name, option, name, phone, email, vehicle, message, status, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * size, page * size - 1);
  if (status !== "all") query = query.eq("status", status);
  const { data, error, count } = await query;
  // A page past the end (its last row just moved to another status) is an empty page, not a failure.
  if (error && error.code !== "PGRST103") throw new Error("Couldn't load the enquiries. Please try again");
  return { rows: (data as ServiceEnquiry[] | null) ?? [], total: count ?? 0 };
}

export async function countNewEnquiries(): Promise<number> {
  if (!supabase) return 0;
  const { count } = await supabase.from("service_enquiries").select("id", { count: "exact", head: true }).eq("status", "new");
  return count ?? 0;
}

/** Tells the red count in the menu to look again. */
export const ENQUIRIES_CHANGED = "delite:service-enquiries";

export async function setEnquiryStatus(id: string, status: EnquiryStatus): Promise<void> {
  if (!supabase) throw new Error("Not connected");
  const { data, error } = await supabase.from("service_enquiries").update({ status, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) throw new Error("Couldn't change the status. Please try again");
  window.dispatchEvent(new Event(ENQUIRIES_CHANGED));
}
