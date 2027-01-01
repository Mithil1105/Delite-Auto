import { clearPrivateReads } from "../../lib/sessionReadCache";
import { supabase } from "../../lib/supabaseClient";
import { readCache } from "../../dealer/lib/transport";
import { announcePublish } from "../../services/cms/publishSignal";
import { ENQUIRIES_CHANGED } from "../../services/services/serviceService";

/** What can be put in the recycle bin besides product history. Only the admin's lists change; the data stays. */
export type BinKind = "service" | "service_enquiry" | "order" | "payment" | "dealer_order";

export interface BinItem {
  id: string;
  /** Order number, "No order" for a payment without one, a service's name, or who sent an enquiry. */
  title: string;
  /** For a service its category, for an enquiry the mobile number. */
  customer: string | null;
  amount: number | null;
  method: string | null;
  status: string | null;
  /** Services only. */
  priceFrom?: boolean | null;
  image?: string | null;
  enquiries?: number | null;
  /** Enquiries only. */
  service?: string | null;
  choice?: string | null;
  createdAt: string;
  deletedAt: string;
  deletedBy: string | null;
  goneAt: string;
}

export interface BinPage {
  rows: BinItem[];
  total: number;
  days: number;
  counts: Partial<Record<BinKind, number>>;
}

/** Rows asked for at once; also the most the server sends. */
export const BIN_BLOCK_SIZE = 50;

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Not connected");
  const { data, error } = await supabase.rpc(fn, args);
  // P0001 is a reason written for the admin; anything else is technical.
  if (error) throw new Error(error.code === "P0001" ? error.message : error.code === "42501" ? "Only an owner or admin can do this" : "Something went wrong. Please try again");
  return data as T;
}

/** The lists were remembered with (or without) this row. */
function forget(kind: BinKind) {
  if (kind === "service" || kind === "service_enquiry") {
    window.dispatchEvent(new Event(ENQUIRIES_CHANGED)); // the red count in the menu
    if (kind === "service") void announcePublish(); // open website pages follow
  } else if (kind === "dealer_order") readCache.clear();
  else clearPrivateReads(kind === "order" ? "admin:orders:" : "admin:payments:");
}

export async function deleteToBin(kind: BinKind, id: string): Promise<void> {
  await call("admin_bin_delete", { p_kind: kind, p_id: id });
  forget(kind);
}

export async function restoreFromBin(kind: BinKind, id: string): Promise<void> {
  await call("admin_bin_restore", { p_kind: kind, p_id: id });
  forget(kind);
}

export const listBin = (kind: BinKind, block: number) => call<BinPage>("admin_bin_list", { p_kind: kind, p_limit: BIN_BLOCK_SIZE, p_offset: (block - 1) * BIN_BLOCK_SIZE });
