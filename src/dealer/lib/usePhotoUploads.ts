import { useCallback, useEffect, useRef, useState } from "react";
import { dealerApi } from "./dealerApi";
import { MAX_PHOTOS, shrinkPhoto, toBase64 } from "./productRequests";

export interface PhotoItem {
  key: string;
  /** The small copy, never the original: drawing several full-size phone photos makes the whole page lag. */
  url: string | null;
  /** Set once the server has it. */
  path: string | null;
  status: "waiting" | "uploading" | "done" | "failed";
  /** 0 to 100, of the bytes really sent. */
  progress: number;
  error: string | null;
}

interface Job {
  file: File;
  small: Blob | null;
  url: string | null;
  controller: AbortController;
}

/** More at once would only share the same connection between them. */
const AT_ONCE = 3;

const reason = (err: unknown) => (err instanceof Error ? err.message : "The photo could not be added");

/** Uploads each photo on its own, a few at a time, so one can be cancelled or retried without the others. */
export function usePhotoUploads(initial: { path: string; url: string | null }[]) {
  const [photos, setPhotos] = useState<PhotoItem[]>(() => initial.map((p) => ({ key: p.path, url: p.url, path: p.path, status: "done", progress: 100, error: null })));
  const jobs = useRef(new Map<string, Job>());
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  // Photos are made small one after another: several big ones at once can freeze a phone.
  const shrinking = useRef(Promise.resolve());

  const patch = useCallback((key: string, change: Partial<PhotoItem>) => setPhotos((list) => list.map((p) => (p.key === key ? { ...p, ...change } : p))), []);

  const next = useCallback(() => {
    while (running.current < AT_ONCE && queue.current.length > 0) {
      const key = queue.current.shift()!;
      const job = jobs.current.get(key);
      if (!job?.small) continue;
      const { small } = job;
      const { signal } = job.controller;
      running.current += 1;
      patch(key, { status: "uploading", progress: 0, error: null });
      void (async () => {
        try {
          const data = await toBase64(small);
          if (signal.aborted) return;
          const { path } = await dealerApi.uploadProductPhoto(data, { signal, onProgress: (progress) => !signal.aborted && patch(key, { progress }) });
          if (!signal.aborted) patch(key, { status: "done", progress: 100, path });
        } catch (err) {
          if (!signal.aborted) patch(key, { status: "failed", error: reason(err) });
        } finally {
          running.current -= 1;
          next();
        }
      })();
    }
  }, [patch]);

  const prepare = (key: string) => {
    shrinking.current = shrinking.current.then(async () => {
      const job = jobs.current.get(key);
      if (!job) return; // cancelled while it waited
      try {
        const small = await shrinkPhoto(job.file);
        if (!jobs.current.has(key)) return;
        job.small = small;
        job.url = URL.createObjectURL(small);
        patch(key, { url: job.url });
        queue.current.push(key);
        next();
      } catch (err) {
        patch(key, { status: "failed", error: reason(err) });
      }
    });
  };

  const add = (chosen: File[]) => {
    const added = chosen.slice(0, MAX_PHOTOS - photos.length).map((file): PhotoItem => {
      const key = crypto.randomUUID();
      jobs.current.set(key, { file, small: null, url: null, controller: new AbortController() });
      return { key, url: null, path: null, status: "waiting", progress: 0, error: null };
    });
    setPhotos((list) => [...list, ...added]);
    added.forEach((p) => prepare(p.key));
  };

  /** Cancels it if it is still uploading. */
  const remove = (key: string) => {
    const job = jobs.current.get(key);
    job?.controller.abort();
    if (job?.url) URL.revokeObjectURL(job.url);
    jobs.current.delete(key);
    queue.current = queue.current.filter((k) => k !== key);
    setPhotos((list) => list.filter((p) => p.key !== key));
  };

  const retry = (key: string) => {
    const job = jobs.current.get(key);
    if (!job) return;
    job.controller = new AbortController();
    patch(key, { status: "waiting", progress: 0, error: null });
    if (!job.small) return prepare(key);
    queue.current.push(key);
    next();
  };

  // Leaving the form stops whatever is still being sent.
  useEffect(() => {
    const all = jobs.current;
    return () => {
      queue.current = [];
      for (const job of all.values()) {
        job.controller.abort();
        if (job.url) URL.revokeObjectURL(job.url);
      }
      all.clear();
    };
  }, []);

  return { photos, add, remove, retry, uploading: photos.filter((p) => p.status === "waiting" || p.status === "uploading").length };
}
