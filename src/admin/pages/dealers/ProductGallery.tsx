import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import type { ProductDetail } from "../../../data/types";
import { supabaseCatalogService } from "../../../services/catalog/supabaseCatalogService";

export function Picture({ src, className }: { src: string | null; className: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span className={`grid place-items-center bg-steel-50 text-steel-500 ${className}`}><ImageOff className="w-5 h-5" aria-label="No image" /></span>;
  return <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className={`block object-contain bg-white ${className}`} />;
}

/** Gallery and description from the same public catalogue the website uses. `undefined` while loading, `null` if unavailable. */
export function useCatalogDetail(templateId: number): ProductDetail | null | undefined {
  const [detail, setDetail] = useState<ProductDetail | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setDetail(undefined);
    // The catalogue reads the id from the end of the slug.
    supabaseCatalogService.getProductBySlug(`product--${templateId}`).then((d) => { if (!cancelled) setDetail(d ?? null); });
    return () => { cancelled = true; };
  }, [templateId]);
  return detail;
}

/** Large image with thumbnails; `fallback` is shown until (or unless) the full gallery loads. */
export function Gallery({ detail, fallback }: { detail: ProductDetail | null | undefined; fallback: string | null }) {
  const [shown, setShown] = useState<string | null>(null);
  const gallery = (detail?.media ?? []).filter((m) => m.type === "image").map((m) => m.src);
  const images = gallery.length > 0 ? gallery : fallback ? [fallback] : [];
  const main = shown ?? images[0] ?? null;
  return (
    <div>
      <div className="border border-line rounded-lg overflow-hidden bg-white"><Picture key={main} src={main} className="w-full h-[320px]" /></div>
      {images.length > 1 && (
        <div className="flex flex-wrap gap-2 mt-2">
          {images.map((src, i) => <button key={src} type="button" onClick={() => setShown(src)} aria-label={`Image ${i + 1}`} aria-pressed={src === main} className={`rounded border overflow-hidden ${src === main ? "border-ink" : "border-line"}`}><Picture src={src} className="w-14 h-14" /></button>)}
        </div>
      )}
    </div>
  );
}
