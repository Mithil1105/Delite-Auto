// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ answer: (() => undefined) as (error?: Error) => void }));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ adminRole: "owner" }) }));
vi.mock("../services/recycleBin", () => ({ deleteToBin: () => new Promise<void>((ok, fail) => { server.answer = (error) => (error ? fail(error) : ok()); }) }));
import { useBinDelete } from "./BinDelete";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("takes the row away at once, brings it back if the delete failed, and floats the message", async () => {
  const reload = vi.fn();
  function List() {
    const bin = useBinDelete("order", reload);
    return <div>{bin.notice}{bin.keep(["A", "B"], (id) => id).map((id) => <p key={id}>{id}{bin.button(id, id)}</p>)}</div>;
  }
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><List /></MemoryRouter>));
  const rows = () => [...host.querySelectorAll("p")].map((p) => p.textContent![0]).join("");
  const press = (name: string) => act(async () => host.querySelector<HTMLButtonElement>(`[aria-label="Delete ${name}"]`)!.click());

  await press("A");
  expect(rows()).toBe("B"); // the server has not answered yet
  expect(reload).not.toHaveBeenCalled();
  await act(async () => server.answer());
  expect(rows()).toBe("B");
  expect(reload).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[role="status"]')!.parentElement!.className).toContain("fixed"); // moves nothing on the page

  await press("B");
  expect(rows()).toBe("");
  await act(async () => server.answer(new Error("Accept or reject this order first")));
  expect(rows()).toBe("B");
  expect(host.querySelector('[role="alert"]')!.textContent).toBe("Accept or reject this order first");
  await act(async () => root.unmount());
});
