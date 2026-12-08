// Product picture and details popup for the dealer's "Catalogue & Pricing" table.
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { btnOutline, btnPrimary, money, Spinner } from "../../../dealer/ui";
import { supabase } from "../../../lib/supabaseClient";
import { supabaseCatalogService } from "../../../services/catalog/supabaseCatalogService";
import type { GridRow } from "./adminDealerApi";
import { Modal } from "./dealerAdminUi";
import { Gallery, useCatalogDetail } from "./ProductGallery";
import { Loader } from "../../../components/ui/Loader";

const directImage = (templateId: number) => `${((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "").replace(/\/$/, "")}/functions/v1/catalog-media?model=product.template&id=${templateId}&field=image_128`;

/** Image URL per product for the rows on screen: one catalogue request, with a direct Odoo image as the fallback. */
export function useProductImages(templateIds: number[]): Map<number, string> {
  const key = [...new Set(templateIds)].sort((a, b) => a - b).join(",");
  const [images, setImages] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const ids = key.split(",").map(Number);
    supabaseCatalogService
      .getProductsPage({ page: 1, pageSize: ids.length, ids })
      .then((r) => r.items, () => [])
      .then((items) => {
        if (cancelled) return;
        const found = new Map(items.map((p) => [p.odooId, p.primaryImage]));
        setImages(new Map(ids.map((id) => [id, found.get(id) ?? directImage(id)])));
      });
    return () => { cancelled = true; };
  }, [key]);
  return images;
}

export function ProductDialog({ row, image, onClose }: { row: GridRow; image: string | null; onClose: () => void }) {
  const detail = useCatalogDetail(row.templateId);
  const [opening, setOpening] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const tags = [detail?.brand?.name, ...(detail?.categories ?? []).map((c) => c.name)].filter(Boolean);
  const price = (p: GridRow["activePrice"]) => (p ? `${money(p.pricePaise)} ${p.taxBasis === "inclusive" ? "incl." : "excl."} tax` : "Not set");

  const openInOdoo = async () => {
    setOpening(true);
    setErr(null);
    const res = await supabase?.functions.invoke<{ url?: string }>("admin-odoo-link", { body: { model: "product.template", id: row.templateId } });
    setOpening(false);
    if (!res?.data?.url) return setErr("Couldn't open Odoo. Your admin role may not allow it.");
    window.open(res.data.url, "_blank", "noopener,noreferrer");
  };

  const facts: [string, string][] = [
    ["Public price", row.publicPricePaise !== null ? money(row.publicPricePaise) : "—"],
    ["Dealer price (live)", price(row.activePrice)],
    ...(row.draftPrice ? [["Dealer price (draft)", price(row.draftPrice)] as [string, string]] : []),
    ["Minimum quantity", String(row.minQty)],
    ["Visible to dealer", row.isVisible ? "Yes" : "No"],
  ];

  return (
    <Modal title="Product details" onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-2">
        <Gallery detail={detail} fallback={image} />
        <div className="space-y-3">
          <h3 className="text-[16px] font-semibold leading-snug">{row.name}</h3>
          <p className="text-[12.5px] text-steel-500">{row.sku ? `SKU ${row.sku}` : `#${row.variantId}`}{tags.length ? ` · ${tags.join(" · ")}` : ""}</p>
          {row.availableInOdoo === false && <p className="text-[12.5px] text-sale">Unavailable in Odoo</p>}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
            {facts.map(([label, value]) => <div key={label} className="contents"><dt className="text-steel-500">{label}</dt><dd className="price">{value}</dd></div>)}
          </dl>
          {detail === undefined && <Loader label="Loading details…" />}
          {detail === null && <p className="text-[13px] text-steel-500">This product isn't in the public catalogue, so there are no more details.</p>}
          {detail?.description && <p className="text-[13px] leading-relaxed whitespace-pre-line">{detail.description}</p>}
          {detail?.fitment && detail.fitment.length > 0 && <p className="text-[12.5px] text-steel-700">Fits: {detail.fitment.map((f) => f.label).join(", ")}</p>}
        </div>
      </div>
      {err && <p role="alert" className="mt-3 text-[13px] text-sale">{err}</p>}
      <div className="flex justify-end gap-2 pt-4">
        <button type="button" className={btnOutline} disabled={opening} onClick={openInOdoo}>{opening && <Spinner />} Open in Odoo <ExternalLink className="w-3.5 h-3.5" aria-hidden /></button>
        <button type="button" className={btnPrimary} onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
