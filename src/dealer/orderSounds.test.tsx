// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DealerToastProvider, useDealerToast } from "./components/DealerToastProvider";
import { OrderUpdateToast } from "./DealerShell";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Plays the server's side: hands a signal to the portal as the live channel would. */
const live = vi.hoisted(() => ({ send: (_payload: Record<string, unknown>) => {} }));
vi.mock("./lib/realtime", async (original) => ({
  ...(await original<typeof import("./lib/realtime")>()),
  useDealerOrderRealtime: (_dealerId: string, _onUpdate: () => void, onPayload: (p: Record<string, unknown>) => void) => {
    live.send = onPayload;
    return { reconnecting: false };
  },
}));

const notes: number[] = [];
const spoken: string[] = [];
class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  createOscillator() {
    const osc = { type: "", frequency: { value: 0 }, connect() {}, stop() {}, start: () => void notes.push(osc.frequency.value) };
    return osc;
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
}

let show: ReturnType<typeof useDealerToast>["showToast"];
const Grab = () => {
  show = useDealerToast().showToast;
  return null;
};

beforeEach(() => {
  vi.useFakeTimers();
  notes.length = 0;
  spoken.length = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("SpeechSynthesisUtterance", class { text: string; constructor(text: string) { this.text = text; } });
  vi.stubGlobal("speechSynthesis", { cancel() {}, speak: (u: { text: string }) => void spoken.push(u.text) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function render(soundEnabled: boolean) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<DealerToastProvider soundEnabled={soundEnabled}><Grab /></DealerToastProvider>));
  return {
    host,
    done() {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("order sounds", () => {
  it("chimes and speaks with the pop-up, and Escape closes it", async () => {
    const view = await render(true);
    await act(async () => show({ kind: "accepted", title: "Order approved", detail: "DLR-1" }));
    await act(async () => void vi.advanceTimersByTime(500));
    expect(view.host.textContent).toBe("Order approvedDLR-1"); // no "sound enabled" or other extra text
    expect(notes).toEqual([659, 784, 988]);
    expect(spoken).toEqual(["Order approved"]);
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(view.host.textContent).toBe("");
    view.done();
  });

  it("announces each thing the server can signal", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<DealerToastProvider><OrderUpdateToast dealerId="d1" /></DealerToastProvider>));
    const signal = async (payload: Record<string, unknown>) => {
      spoken.length = 0;
      await act(async () => live.send({ orderId: "o1", orderNumber: "DLR-1", ...payload }));
      await act(async () => void vi.advanceTimersByTime(500));
      return [host.querySelector('[role="status"]')?.textContent?.replace("\n", " ") ?? null, ...spoken];
    };
    expect(await signal({ status: "confirmed", cause: "accepted" })).toEqual(["Order approvedDLR-1", "Order approved"]);
    // The plain status signal that follows must not replace the decision or cut its voice.
    expect(await signal({ status: "confirmed" })).toEqual(["Order approvedDLR-1"]);
    expect(await signal({ status: "cancelled", cause: "rejected", reason: "Out of stock" })).toEqual(["Order rejectedDLR-1 Reason: Out of stock", "Order rejected"]);
    expect(await signal({ status: "cancelled" })).toEqual(["Order rejectedDLR-1 Reason: Out of stock"]);
    expect(await signal({ status: "confirmed", cause: "tracking_updated", milestone: "delivered" })).toEqual(["DeliveredDLR-1", "Delivered"]);
    expect(await signal({ status: "confirmed", cause: "tracking_updated", milestone: "packed" })).toEqual(["Packed / readyDLR-1", "Packed"]);
    expect(await signal({ status: "confirmed", cause: "tracking_updated" })).toEqual(["Tracking updatedDLR-1", "Tracking updated"]);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await signal({ status: "confirmed" })).toEqual(["Order approvedDLR-1", "Order approved"]); // confirmed in Odoo
    act(() => root.unmount());
    host.remove();
  });

  it("holds an alert the browser would block, and plays it on the next click", async () => {
    const activation = { hasBeenActive: false };
    Object.defineProperty(navigator, "userActivation", { value: activation, configurable: true });
    const view = await render(true);
    await act(async () => show({ kind: "accepted", title: "Order approved", detail: "DLR-1" }));
    await act(async () => void vi.advanceTimersByTime(500));
    expect(spoken).toEqual([]);
    expect(view.host.textContent).toContain("Click anywhere to hear this alert.");
    activation.hasBeenActive = true;
    await act(async () => void window.dispatchEvent(new Event("pointerup")));
    await act(async () => void window.dispatchEvent(new Event("pointerup"))); // played once only
    await act(async () => void vi.advanceTimersByTime(500));
    expect(spoken).toEqual(["Order approved"]);
    expect(notes).toEqual([659, 784, 988]);
    view.done();
    Reflect.deleteProperty(navigator, "userActivation");
  });

  it("stays silent when muted but still shows the pop-up", async () => {
    const view = await render(false);
    await act(async () => show({ kind: "rejected", title: "Order rejected", detail: "DLR-1" }));
    await act(async () => void vi.advanceTimersByTime(500));
    expect(view.host.textContent).toContain("Order rejected");
    expect(notes).toEqual([]);
    expect(spoken).toEqual([]);
    view.done();
  });
});
