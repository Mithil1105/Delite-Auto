// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it } from "vitest";
import { useYourProduct } from "./YourProduct";

function Page({ slug }: { slug: string }) {
  const yours = useYourProduct(slug);
  const { search } = useLocation();
  return <>{`${yours}|${search}`}</>;
}
async function open(url: string, slug: string) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={[url]}><Page slug={slug} /></MemoryRouter>));
  const text = host.textContent;
  await act(async () => root.unmount());
  return text;
}
beforeEach(() => sessionStorage.clear());

it("shows a shopper nothing", async () => {
  expect(await open("/product/mats--1", "mats--1")).toBe("false|");
});

it("marks the dealer's product, cleans the address, and survives a reload but not another product", async () => {
  expect(await open("/product/mats--1?yours=1&ref=a", "mats--1")).toBe("true|?ref=a");
  expect(await open("/product/mats--1", "mats--1")).toBe("true|");
  expect(await open("/product/lamp--2", "lamp--2")).toBe("false|");
});
