// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => {
  const state = { emit: (_event: string) => {}, removed: 0, joined: 0 };
  const channel = {
    on(_type: string, _filter: unknown, handler: (msg: { event: string; payload: unknown }) => void) {
      state.emit = (event) => handler({ event, payload: {} });
      return channel;
    },
    subscribe() {
      state.joined++;
      return channel;
    },
  };
  const client = {
    channel: () => channel,
    removeChannel: () => state.removed++,
    auth: { onAuthStateChange: () => {} },
  };
  return { state, client };
});
vi.mock("../../lib/supabaseClient", () => ({ supabase: fake.client }));

import { useDealerOrderRealtime, useDealerPortalRealtime } from "./realtime";
import { dataChanged } from "./transport";
import { useApi } from "../ui";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => vi.useRealTimers());

describe("dealer live updates", () => {
  it("keeps the shared channel when one screen using it closes", async () => {
    vi.useFakeTimers();
    const portal = vi.fn();
    const orders = vi.fn();
    const Shell = () => {
      useDealerPortalRealtime("d1", portal);
      return null;
    };
    const OrdersPage = () => {
      useDealerOrderRealtime("d1", orders);
      return null;
    };
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<><Shell /><OrdersPage /></>));
    await act(async () => root.render(<><Shell /></>));
    await act(async () => {
      vi.advanceTimersByTime(2000);
      fake.state.emit("portal_updated");
      vi.advanceTimersByTime(400);
    });
    expect(fake.state.joined).toBe(1);
    expect(fake.state.removed).toBe(0);
    expect(portal).toHaveBeenCalledTimes(1);
    expect(orders).not.toHaveBeenCalled();

    await act(async () => root.unmount());
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(fake.state.removed).toBe(1);
  });

  it("refetches open screens after a change without going back to the loader", async () => {
    let moq = 50;
    const seen: string[] = [];
    const Screen = () => {
      const { data, loading } = useApi(async () => moq, []);
      seen.push(loading ? "loading" : String(data));
      return null;
    };
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Screen />));
    seen.length = 0;
    moq = 25;
    await act(async () => dataChanged());
    expect(seen).not.toContain("loading");
    expect(seen.at(-1)).toBe("25");
    await act(async () => root.unmount());
  });
});
