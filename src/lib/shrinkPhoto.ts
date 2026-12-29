const LONGEST_SIDE = 1920;

/**
 * A picture ready to upload: at most 1920 px on its longest side, as WebP. A photo of several MB becomes about 100-300 KB
 * and looks the same on the website. The file itself is kept when it is already small, or when this browser can't do it.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  if (file.size < 150 * 1024 || !/^image\/(png|jpeg|webp)$/.test(file.type) || typeof createImageBitmap !== "function") return file;
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const pen = canvas.getContext("2d");
    if (!pen) return file;
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.85));
    // Some browsers answer with a PNG instead.
    if (small?.type !== "image/webp" || small.size >= file.size) return file;
    return new File([small], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}
