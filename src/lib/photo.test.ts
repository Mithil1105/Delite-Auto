// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fastPhoto, installPhotoFallback, photoSource } from "./photo";

const media = "https://x.supabase.co/functions/v1/catalog-media?model=product.template&id=7&field=image_1024";
const stored = "https://x.supabase.co/storage/v1/object/public/product-media/product.template/7";

it("goes straight to the stored photo, in the size asked for", () => {
  expect(fastPhoto(`${media}&v=2026-01-02-03-04-05`)).toBe(`${stored}/image_1024/2026-01-02-03-04-05`);
  expect(fastPhoto(`${media}&v=2026-01-02-03-04-05`, "image_128")).toBe(`${stored}/image_128/2026-01-02-03-04-05`);
  expect(fastPhoto("https://x.supabase.co/functions/v1/catalog-media?model=product.public.category&id=3&field=cover_image&v=1")).toContain("/product.public.category/3/cover_small/1");
});

it("leaves other pictures alone and keeps the live address when the version is unknown", () => {
  expect(fastPhoto(null)).toBeNull();
  expect(fastPhoto("/images/a.webp")).toBe("/images/a.webp");
  expect(fastPhoto(media, "image_512")).toBe(media.replace("image_1024", "image_512"));
  expect(photoSource("https://x.supabase.co/a.png")).toBeNull();
});

it("a photo that isn't stored yet is fetched the old way; only a second failure reaches the page", () => {
  installPhotoFallback();
  const img = document.body.appendChild(new Image());
  const failed = vi.fn();
  img.addEventListener("error", failed);
  img.src = `${stored}/image_512/1`;
  img.dispatchEvent(new Event("error"));
  expect(img.src).toBe("https://x.supabase.co/functions/v1/catalog-media?model=product.template&id=7&field=image_512&v=1");
  expect(failed).not.toHaveBeenCalled();
  img.dispatchEvent(new Event("error"));
  expect(failed).toHaveBeenCalledOnce();
});
