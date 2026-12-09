// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { Pager } from "./Pager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mount = async (props: Partial<Parameters<typeof Pager>[0]> = {}) => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const onPage = vi.fn();
  const view = (p: number) => root.render(<Pager totalPages={9} onPage={onPage} summary="422 products" {...props} page={p} />);
  await act(async () => view(props.page ?? 1));
  return { host, root, onPage, rerender: (p: number) => act(async () => view(p)) };
};
const btn = (host: HTMLElement, t: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === t) as HTMLButtonElement;
const type = async (el: HTMLInputElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("Pager", () => {
  it("steps with Previous / Next and disables them at the ends", async () => {
    const { host, root, onPage, rerender } = await mount({ page: 1 });
    expect(btn(host, "Previous").disabled).toBe(true);
    await act(async () => btn(host, "Next").click());
    expect(onPage).toHaveBeenLastCalledWith(2);
    await rerender(9);
    expect(btn(host, "Next").disabled).toBe(true);
    await act(async () => btn(host, "Previous").click());
    expect(onPage).toHaveBeenLastCalledWith(8);
    await act(async () => root.unmount());
  });

  it("jumps to a typed page on Enter, and keeps it within 1..last", async () => {
    const { host, root, onPage } = await mount({ page: 2 });
    const input = host.querySelector<HTMLInputElement>('[aria-label="Go to page"]')!;
    await type(input, "7");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(onPage).toHaveBeenLastCalledWith(7);
    await type(input, "99");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(onPage).toHaveBeenLastCalledWith(9);
    expect(input.value).toBe("9");
    await type(input, "0");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(onPage).toHaveBeenLastCalledWith(1);
    await act(async () => root.unmount());
  });

  it("ignores letters, an empty box and the page it is already on", async () => {
    const { host, root, onPage } = await mount({ page: 3 });
    const input = host.querySelector<HTMLInputElement>('[aria-label="Go to page"]')!;
    await type(input, "ab");
    expect(input.value).toBe("");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(onPage).not.toHaveBeenCalled();
    expect(input.value).toBe("3");
    await type(input, "3");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(onPage).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  it("follows the page when it changes from outside, and draws nothing for one page", async () => {
    const { host, root, rerender } = await mount({ page: 1 });
    await rerender(5);
    expect(host.querySelector<HTMLInputElement>('[aria-label="Go to page"]')!.value).toBe("5");
    await act(async () => root.unmount());
    const one = await mount({ page: 1, totalPages: 1 });
    expect(one.host.textContent).toBe("");
    await act(async () => one.root.unmount());
  });
});
