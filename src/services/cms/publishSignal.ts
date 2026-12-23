import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { clearCached } from "../../lib/swrCache";

/**
 * Lets an open website update itself after an admin presses Publish, with no page refresh.
 *
 * The admin sends an empty "published" message on a Supabase Realtime broadcast channel; open pages
 * drop their stored copy of published content and read it again. The message carries no data, so a
 * fake one can only cause a re-read of public content, and messages close together are merged.
 * As a fallback, a tab that is returned to after a minute also re-reads.
 */
const CHANNEL = "cms-published";
const EVENT = "published";

type Channel = ReturnType<NonNullable<typeof supabase>["channel"]>;

let channel: Channel | null = null;
let revision = 0;
let lastRead = Date.now();
let pending: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(revision: number) => void>();
const resets = new Set<() => void>();

function refresh() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    lastRead = Date.now();
    clearCached("cms:");
    resets.forEach((reset) => reset());
    revision += 1;
    listeners.forEach((listener) => listener(revision));
  }, 300);
}

function join() {
  if (!supabase || channel) return;
  channel = supabase.channel(CHANNEL).on("broadcast", { event: EVENT }, refresh);
  channel.subscribe();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastRead > 60_000) refresh();
  });
}

/** For hooks that keep their own copy in memory: forget it before the next read. */
export function onContentPublished(reset: () => void): void {
  resets.add(reset);
}

/** A number that goes up each time content is published; put it in the effect that loads content. */
export function useCmsRevision(): number {
  const [current, setCurrent] = useState(revision);
  useEffect(() => {
    join();
    listeners.add(setCurrent);
    setCurrent(revision);
    return () => {
      listeners.delete(setCurrent);
    };
  }, []);
  return current;
}

/** Called after a successful publish. A failure here never fails the publish: pages still update on reload. */
export async function announcePublish(): Promise<void> {
  if (!supabase) return;
  const own = channel;
  try {
    const sender = own ?? supabase.channel(CHANNEL);
    await sender.send({ type: "broadcast", event: EVENT, payload: {} });
    if (!own) await supabase.removeChannel(sender);
  } catch (err) {
    console.warn("[publish] couldn't tell open pages to refresh", err);
  }
}
