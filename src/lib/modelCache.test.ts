// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetModelFile, isModelSaved, isWholeGlb, loadModelFile } from "./modelCache";

/** A tiny file with a real .glb header. */
function glb(size = 64): ArrayBuffer {
  const buffer = new ArrayBuffer(size);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, size, true);
  return buffer;
}

const reply = (body: ArrayBuffer) => new Response(body, { headers: { "content-length": String(body.byteLength), "last-modified": "Mon, 01 Dec 2026 00:00:00 GMT" } });

const saved = new Map<string, Response>();
const fakeStore = {
  match: async (url: string) => saved.get(url)?.clone(),
  put: async (url: string, res: Response) => void saved.set(url, res),
  delete: async (url: string) => saved.delete(url),
};
const fetchMock = vi.fn();
const URL_ = "https://example.test/models/delite.glb";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] }); // the later "has it changed?" check must not run here
  saved.clear();
  window.localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("caches", { open: async () => fakeStore });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("loadModelFile", () => {
  it("downloads once, then reads the copy on the device without any request", async () => {
    fetchMock.mockResolvedValueOnce(reply(glb()));
    const seen: number[] = [];
    const first = await loadModelFile(URL_, { onProgress: (p) => seen.push(p) });
    expect(first.fromDevice).toBe(false);
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(1);
    await settle();
    expect(isModelSaved("delite.glb")).toBe(true);

    const progress = vi.fn();
    const second = await loadModelFile(URL_, { onProgress: progress });
    expect(second.fromDevice).toBe(true);
    expect(second.buffer.byteLength).toBe(64);
    expect(progress).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tries a second time and never keeps an incomplete file", async () => {
    fetchMock.mockResolvedValueOnce(reply(glb().slice(0, 40))).mockResolvedValueOnce(reply(glb()));
    const loading = loadModelFile(URL_);
    await settle();
    expect(saved.size).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await loading).buffer.byteLength).toBe(64);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("replaces a broken copy on the device", async () => {
    saved.set(URL_, new Response(new ArrayBuffer(8)));
    fetchMock.mockResolvedValueOnce(reply(glb()));
    const got = await loadModelFile(URL_);
    expect(got.fromDevice).toBe(false);
    expect(isWholeGlb(got.buffer)).toBe(true);
  });

  it("forgets a copy that could not be used", async () => {
    fetchMock.mockResolvedValueOnce(reply(glb()));
    await loadModelFile(URL_);
    await settle();
    await forgetModelFile(URL_);
    expect(saved.size).toBe(0);
    expect(isModelSaved("delite.glb")).toBe(false);
  });

  it("still loads where there is no Cache Storage", async () => {
    vi.stubGlobal("caches", undefined);
    fetchMock.mockResolvedValueOnce(reply(glb()));
    expect((await loadModelFile(URL_)).buffer.byteLength).toBe(64);
    expect(isModelSaved("delite.glb")).toBe(false);
  });
});
