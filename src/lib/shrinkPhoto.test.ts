// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { shrinkPhoto } from "./shrinkPhoto";
import { mediaPublicUrl } from "../services/cms/publishedCmsService";

const photo = (kb: number, type = "image/png") => new File([new Uint8Array(kb * 1024)], "banner.png", { type });
function browser(answer: Blob | null) {
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (done: (b: Blob | null) => void) => done(answer) };
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 3840, height: 2160, close: vi.fn() })));
  vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
  return canvas;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("makes a big picture smaller before it is uploaded", async () => {
  const canvas = browser(new Blob([new Uint8Array(1000)], { type: "image/webp" }));
  const small = await shrinkPhoto(photo(1800));
  expect([small.name, small.type, small.size]).toEqual(["banner.webp", "image/webp", 1000]);
  expect([canvas.width, canvas.height]).toEqual([1920, 1080]);
});

it("keeps the file when it is small, or when the browser can't make a WebP", async () => {
  browser(new Blob([new Uint8Array(10)], { type: "image/png" }));
  const small = photo(20);
  const big = photo(1800);
  expect(await shrinkPhoto(small)).toBe(small);
  expect(await shrinkPhoto(big)).toBe(big);
});

it("shows the small copy of an old heavy upload, and any other upload as it is", () => {
  expect(mediaPublicUrl("user/1791722151438-e334db5a.png")).toBe("/images/uploads/1791722151438.webp");
  expect(mediaPublicUrl("user/1799999999999-abc.webp")).toContain("/marketing-media/user/1799999999999-abc.webp");
});
