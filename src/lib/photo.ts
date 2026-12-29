/**
 * Product photos and brand pictures. The server names them by a `catalog-media` address, which has to look the photo
 * up on every request. Almost all of them already sit, ready to download, in public storage under a name that can be
 * worked out from that address, so the browser goes straight there. A photo that isn't stored yet falls back to
 * `catalog-media`, which also stores it for the next visitor. See Documentations MD/site-wide-speed.md.
 */
type PhotoSize = "image_128" | "image_512" | "image_1024";

const MEDIA_PATH = "/functions/v1/catalog-media";
const STORED_PATH = "/storage/v1/object/public/product-media/";

export function fastPhoto<T extends string | null | undefined>(url: T, size?: PhotoSize): T {
  if (!url?.includes(MEDIA_PATH)) return url;
  try {
    const u = new URL(url);
    const model = u.searchParams.get("model");
    const id = u.searchParams.get("id");
    let field = u.searchParams.get("field") ?? "image_1024";
    // Brand and category pictures are stored at full size (often over 1 MB); the site shows the small copy.
    if (field === "cover_image") field = "cover_small";
    else if (size) field = size;
    const v = u.searchParams.get("v");
    if (!v) {
      if (field !== "cover_small") u.searchParams.set("field", field);
      return u.href as T;
    }
    return `${u.origin}${STORED_PATH}${model}/${id}/${field}/${v}` as T;
  } catch {
    return url;
  }
}

/** The `catalog-media` address of a stored photo. Null for any other picture. */
export function photoSource(stored: string): string | null {
  const at = stored.indexOf(STORED_PATH);
  if (at < 0) return null;
  const [model, id, field, v] = stored.slice(at + STORED_PATH.length).split("/");
  return v ? `${stored.slice(0, at)}${MEDIA_PATH}?model=${model}&id=${id}&field=${field}&v=${v}` : null;
}

/** Catches a stored photo that isn't there before the page's own "no photo" handling sees it. */
export function installPhotoFallback(): void {
  window.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const source = photoSource(img.src);
      if (!source) return;
      e.stopImmediatePropagation();
      img.src = source;
    },
    true
  );
}
