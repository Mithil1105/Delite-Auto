// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabaseClient", () => ({ supabase: { auth: { onAuthStateChange: () => {}, getSession: async () => ({ data: { session: { access_token: "t" } } }), getUser: async () => ({ error: null }), signOut: async () => {} } } }));
vi.mock("./productRequests", async (original) => ({ ...(await original<object>()), shrinkPhoto: async (f: File) => f, toBase64: async (f: File) => `data-${f.name}` }));

import { usePhotoUploads } from "./usePhotoUploads";

/** Stands in for the browser's request, so a test decides when bytes move and when the server answers. */
class FakeXhr {
  static all: FakeXhr[] = [];
  upload: { onprogress?: (e: unknown) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  onloadend?: () => void;
  status = 0;
  responseText = "";
  body = "";
  aborted = false;
  open() {}
  setRequestHeader() {}
  send(body: string) {
    this.body = body;
    FakeXhr.all.push(this);
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
    this.onloadend?.();
  }
  sent(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  answer(status: number, body: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.onload?.();
    this.onloadend?.();
  }
}

let root: Root;
let hook: ReturnType<typeof usePhotoUploads>;
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
const add = async (...names: string[]) => {
  act(() => hook.add(names.map((n) => new File(["x"], n))));
  await flush();
};
const request = (name: string) => FakeXhr.all.findLast((x) => x.body.includes(`data-${name}`))!;
const states = () => hook.photos.map((p) => p.status);

beforeEach(() => {
  FakeXhr.all = [];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  root = createRoot(document.createElement("div"));
  const Probe = () => {
    hook = usePhotoUploads([]);
    return null;
  };
  act(() => root.render(<Probe />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe("usePhotoUploads", () => {
  it("previews every photo at once, sends three at a time and keeps the chosen order", async () => {
    await add("a", "b", "c", "d");
    expect(hook.photos.every((p) => p.url === "blob:x")).toBe(true);
    expect(states()).toEqual(["uploading", "uploading", "uploading", "waiting"]);
    act(() => request("b").sent(40, 100));
    expect(hook.photos[1].progress).toBe(40);
    request("c").answer(200, { path: "p-c" });
    await flush();
    expect(states()).toEqual(["uploading", "uploading", "done", "uploading"]);
    for (const n of ["d", "b", "a"]) request(n).answer(200, { path: `p-${n}` });
    await flush();
    expect(hook.photos.map((p) => p.path)).toEqual(["p-a", "p-b", "p-c", "p-d"]);
    expect(hook.uploading).toBe(0);
  });

  it("cancels only the chosen photo, and its place goes to the next one waiting", async () => {
    await add("a", "b", "c", "d");
    act(() => hook.remove(hook.photos[1].key));
    await flush();
    expect(request("b").aborted).toBe(true);
    expect(request("a").aborted).toBe(false);
    expect(states()).toEqual(["uploading", "uploading", "uploading"]);
    expect(request("d")).toBeDefined();
  });

  it("shows why a photo failed and sends it again on retry", async () => {
    await add("a");
    request("a").answer(422, { error: { code: "VALIDATION", message: "Only JPEG" } });
    await flush();
    expect(hook.photos[0]).toMatchObject({ status: "failed", error: "Only JPEG" });
    act(() => hook.retry(hook.photos[0].key));
    await flush();
    request("a").answer(200, { path: "p-a" });
    await flush();
    expect(hook.photos[0]).toMatchObject({ status: "done", path: "p-a", error: null });
  });

  it("stops sending when the form closes", async () => {
    await add("a", "b");
    act(() => root.unmount());
    expect(FakeXhr.all.every((x) => x.aborted)).toBe(true);
    root = createRoot(document.createElement("div"));
  });
});
