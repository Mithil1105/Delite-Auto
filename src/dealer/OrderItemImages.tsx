import { fastPhoto } from "../lib/photo";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ImageOff, X } from "lucide-react";

export interface OrderPhoto { id: string; url: string; alt: string }

/** Clickable order-line thumbnail and text, opening the current Odoo product gallery. */
export function OrderItemImages({ name, imageUrl, media = [], children }: { name: string; imageUrl: string | null; media?: OrderPhoto[]; children?: ReactNode }) {
  const photos = [...media];
  if (imageUrl && !photos.some((photo) => photo.url === imageUrl)) photos.unshift({ id: `main-${imageUrl}`, url: imageUrl, alt: name });
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [broken, setBroken] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Close only the preview: the admin's order dialog listens for Escape too.
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
      if (event.key === "ArrowLeft") setIndex((current) => (current - 1 + photos.length) % photos.length);
      if (event.key === "ArrowRight") setIndex((current) => (current + 1) % photos.length);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, photos.length]);

  return <>
    <button ref={trigger} type="button" disabled={!photos.length} onClick={() => { setBroken(false); setIndex(0); setOpen(true); }} className="group flex min-w-0 items-center gap-3 text-left disabled:cursor-default">
      <span className="sr-only">{photos.length ? "Preview product images: " : "No product image: "}{children ? "" : name}</span>
      <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-white group-enabled:group-hover:border-ink">
        {imageUrl && !broken ? <img src={fastPhoto(imageUrl)} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain" /> : <ImageOff className="h-5 w-5 text-steel-400" aria-hidden />}
      </span>
      {children && <span className="min-w-0 group-enabled:group-hover:underline">{children}</span>}
    </button>
    {open && photos.length > 0 && createPortal(
      <div className="fixed inset-0 z-[200] grid place-items-center bg-slate-950/65 p-4" onClick={() => setOpen(false)}>
        <section role="dialog" aria-modal="true" aria-label={`Product images: ${name}`} className="w-full min-w-0 max-w-4xl max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto rounded-xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
          <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-5 sm:py-4">
            <h2 className="min-w-0 truncate font-semibold">{name}</h2>
            <button type="button" autoFocus onClick={() => setOpen(false)} aria-label="Close product preview" className="grid h-10 w-10 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-md hover:bg-steel-50"><X className="h-5 w-5" /></button>
          </header>
          <div className="relative grid min-h-[min(300px,60dvh)] place-items-center bg-steel-50 p-4 sm:min-h-[min(480px,65dvh)]">
            <img src={photos[index].url} alt={photos[index].alt || name} className="max-h-[65vh] max-w-full object-contain" />
            {photos.length > 1 && <>
              <button type="button" onClick={() => { setBroken(false); setIndex((index - 1 + photos.length) % photos.length); }} aria-label="Previous image" className="absolute left-3 grid h-10 w-10 place-items-center rounded-full border border-line bg-white shadow"><ChevronLeft /></button>
              <button type="button" onClick={() => { setBroken(false); setIndex((index + 1) % photos.length); }} aria-label="Next image" className="absolute right-3 grid h-10 w-10 place-items-center rounded-full border border-line bg-white shadow"><ChevronRight /></button>
            </>}
          </div>
          {photos.length > 1 && <div className="flex gap-2 overflow-x-auto border-t border-line p-3">{photos.map((photo, i) => <button key={`${photo.id}-${i}`} type="button" onClick={() => { setBroken(false); setIndex(i); }} aria-label={`Show image ${i + 1} of ${photos.length}`} aria-pressed={index === i} className={`h-14 w-14 shrink-0 first:ml-auto last:mr-auto overflow-hidden rounded border ${index === i ? "border-ink ring-1 ring-ink" : "border-line"}`}><img src={photo.url} alt="" className="h-full w-full object-contain" /></button>)}</div>}
        </section>
      </div>, document.body
    )}
  </>;
}
