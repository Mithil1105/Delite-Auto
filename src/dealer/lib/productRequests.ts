// Shapes, labels and photo handling for products a dealer offers to sell on Delite, shared by the dealer and admin screens.
import type { ProductRequestStatus, ProductVehicle } from "../../../supabase/functions/_shared/dealer/types";

export type { ProductRequestStatus, ProductVehicle };

export interface ProductOptions {
  brands: { id: number; name: string }[];
  types: { id: number; name: string }[];
}

export interface ProductRequest {
  id: string;
  number: string;
  status: ProductRequestStatus;
  name: string;
  description: string;
  sku: string | null;
  barcode: string | null;
  vehicle: ProductVehicle;
  brandId: number | null;
  brandName: string | null;
  typeId: number | null;
  typeName: string | null;
  fits: string | null;
  dealerPricePaise: number;
  gstRate: number;
  hsnCode: string | null;
  quantity: number;
  weightGrams: number | null;
  photos: { path: string; url: string | null }[];
  note: string | null;
  published: boolean;
  /** The dealer's reason while Delite has not answered a request to remove it. */
  removalReason: string | null;
  /** What Odoo says right now; null when it did not answer. */
  odooState: "live" | "hidden" | "archived" | "deleted" | null;
  /** Its page on the website while it is live there. Only the dealer's list has it. */
  liveSlug?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the dealer's form sends. */
export interface ProductRequestInput {
  id?: string;
  name: string;
  description: string;
  sku: string | null;
  barcode: string | null;
  vehicle: ProductVehicle;
  brandId: number | null;
  brandName: string | null;
  typeId: number | null;
  fits: string | null;
  dealerPricePaise: number;
  gstRate: number;
  hsnCode: string | null;
  quantity: number;
  weightGrams: number | null;
  photos: string[];
}

export const VEHICLE_LABELS: Record<ProductVehicle, string> = { car: "Car", bike: "Bike", both: "Car and bike" };

export const PRODUCT_STATUS: Record<ProductRequestStatus, { label: string; badge: string }> = {
  pending: { label: "Waiting for approval", badge: "bg-amber-100 text-amber-800" },
  changes_needed: { label: "Changes needed", badge: "bg-orange-100 text-orange-800" },
  publishing: { label: "Being created in Odoo", badge: "bg-sky-100 text-sky-800" },
  approved: { label: "Approved", badge: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", badge: "bg-sale/10 text-sale" },
  archived: { label: "Archived", badge: "bg-steel-100 text-steel-700" },
};

/** Approved here, but somebody archived or deleted it in Odoo itself. */
export const goneFromOdoo = (r: ProductRequest) => r.status === "approved" && (r.odooState === "archived" || r.odooState === "deleted");

export const MAX_PHOTOS = 6;
/** The server takes at most 1.5 million base64 characters per photo. */
const MAX_BASE64 = 1_400_000;

/**
 * Shrinks a photo to a JPEG the website can always show. 1280 pixels is sharp on the
 * product page and usually a few hundred KB, where a phone photo is several MB.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This photo can't be read. Use a JPG or PNG.");
  }
  try {
    for (const [side, quality] of [[1280, 0.8], [1280, 0.6], [1000, 0.5]] as const) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const pen = canvas.getContext("2d");
      if (!pen) break;
      pen.fillStyle = "#fff"; // a see-through PNG would otherwise turn black
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.imageSmoothingQuality = "high";
      pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // toBlob works in the background, so the page doesn't freeze while photos are prepared.
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size * 4 / 3 <= MAX_BASE64) return blob;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("This photo is too large. Choose a smaller one.");
}

export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("This photo can't be read. Use a JPG or PNG."));
    reader.readAsDataURL(blob);
  });
}
