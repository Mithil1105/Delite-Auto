import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

/**
 * "Something changed, go refetch" signals over private broadcast channels — see
 * `supabase/functions/_shared/dealer/deps.ts` (SupabaseRealtime) and the RLS policy on
 * `realtime.messages` in the order-tracking migration. The payload is never trusted as data.
 *
 * supabase-js hands every caller the same channel object for a topic, so a screen that removed
 * "its" channel would silence all the others. Each topic is therefore joined once and shared.
 */
type Listener = { onEvent: (event: string, payload: unknown) => void; onStatus?: (status: string) => void };
type Topic = { listeners: Set<Listener>; status: string | null; remove: () => void; closing?: ReturnType<typeof setTimeout> };

const topics = new Map<string, Topic>();

function listen(name: string, listener: Listener): () => void {
  const client = supabase;
  if (!client) return () => {};
  let topic = topics.get(name);
  if (!topic) {
    const channel = client.channel(name, { config: { private: true } });
    const created: Topic = { listeners: new Set(), status: null, remove: () => void client.removeChannel(channel) };
    topics.set(name, created);
    topic = created;
    channel
      .on("broadcast", { event: "*" }, (msg) => created.listeners.forEach((l) => l.onEvent(msg.event, msg.payload)))
      // supabase-js retries with backoff by itself; listeners only get told the state.
      .subscribe((status) => {
        created.status = status;
        created.listeners.forEach((l) => l.onStatus?.(status));
      });
  }
  const joined = topic;
  clearTimeout(joined.closing);
  joined.listeners.add(listener);
  if (joined.status) listener.onStatus?.(joined.status);
  return () => {
    joined.listeners.delete(listener);
    // A short wait so moving between screens doesn't leave and re-join the channel.
    if (joined.listeners.size === 0) {
      joined.closing = setTimeout(() => {
        topics.delete(name);
        joined.remove();
      }, 1000);
    }
  };
}

/** Calls `onBack` once the connection returns after a drop, to pick up whatever was missed. */
function reconnects(onBack: () => void, onState?: (reconnecting: boolean) => void): (status: string) => void {
  let dropped = false;
  return (status) => {
    if (status === "SUBSCRIBED") {
      if (dropped) onBack();
      dropped = false;
      onState?.(false);
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      dropped = true;
      onState?.(true);
    }
  };
}

type OrderUpdate = { orderId: string; orderNumber?: string; status: string; cause?: "accepted" | "rejected" | "tracking_updated" | "payment_received" | "payment_undone"; milestone?: string | null; reason?: string | null };

/** Order and support-request changes on the dealer's own channel (`dealer-orders:{dealerId}`). */
export function useDealerOrderRealtime(dealerId: string | null, onUpdate: () => void, onPayload?: (p: OrderUpdate) => void): { reconnecting: boolean } {
  const [reconnecting, setReconnecting] = useState(false);
  const cb = useRef(onUpdate);
  cb.current = onUpdate;
  const payloadCb = useRef(onPayload);
  payloadCb.current = onPayload;

  useEffect(() => {
    if (!dealerId) return;
    return listen(`dealer-orders:${dealerId}`, {
      onEvent: (event, payload) => {
        if (event === "order_updated") {
          cb.current();
          payloadCb.current?.(payload as OrderUpdate);
        } else if (event === "support_updated") {
          // A reply to a support request: refetch only, no order toast.
          cb.current();
        }
      },
      onStatus: reconnects(() => cb.current(), setReconnecting),
    });
  }, [dealerId]);

  return { reconnecting };
}

/** Delite changed something this dealer can see: products, prices, MOQ, offers, branding, terms or
 * account status. Several quick edits are answered with one refetch. */
export function useDealerPortalRealtime(dealerId: string | null, onChange: () => void): void {
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    if (!dealerId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => cb.current(), 300);
    };
    const stop = listen(`dealer-orders:${dealerId}`, {
      onEvent: (event) => {
        if (event === "portal_updated") changed();
      },
      onStatus: reconnects(changed),
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [dealerId]);
}

/** Admin-side equivalent: a global "pending-order count changed" signal, no dealer scoping needed. */
export function useAdminPendingOrdersRealtime(enabled: boolean, onUpdate: () => void): void {
  const cb = useRef(onUpdate);
  cb.current = onUpdate;

  useEffect(() => {
    if (!enabled) return;
    return listen("admin-dealer-orders", {
      onEvent: (event) => {
        if (event === "pending_count_changed") cb.current();
      },
    });
  }, [enabled]);
}
