import { describe, expect, it } from "vitest";
import { clientIp, limitedHandler, type HitCounter } from "./core.ts";

const rule = { name: "t", limit: 2, windowSeconds: 60 };
const ok = () => new Response("ok");
const req = (headers: Record<string, string> = {}, method = "POST") => new Request("https://fn.test", { method, headers });

function memoryCounter(): HitCounter & { keys: string[] } {
  const seen = new Map<string, number>();
  const keys: string[] = [];
  return Object.assign(async (key: string, limit: number) => {
    keys.push(key);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return seen.get(key)! > limit ? 42 : 0;
  }, { keys });
}

describe("limitedHandler", () => {
  it("answers 429 with Retry-After past the limit, per caller", async () => {
    const run = limitedHandler(memoryCounter(), rule, ok);
    const a = () => run(req({ "cf-connecting-ip": "1.1.1.1" }));
    expect((await a()).status).toBe(200);
    expect((await a()).status).toBe(200);
    const blocked = await a();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("42");
    expect((await run(req({ "cf-connecting-ip": "2.2.2.2" }))).status).toBe(200);
  });
  it("does not count preflights and lets requests through if the counter fails", async () => {
    const counter = memoryCounter();
    await limitedHandler(counter, rule, ok)(req({}, "OPTIONS"));
    expect(counter.keys).toEqual([]);
    const broken = limitedHandler(async () => { throw new Error("down"); }, rule, ok);
    expect((await broken(req())).status).toBe(200);
  });
  it("alongside: starts the handler at once, tells it when the caller is over the limit, and still answers 429", async () => {
    const acted: boolean[] = [];
    const run = limitedHandler(memoryCounter(), { ...rule, limit: 1, alongside: true }, async (_req, allowed) => {
      if (!(await allowed)) return new Response(null, { status: 500 });
      acted.push(true);
      return ok();
    });
    expect((await run(req())).status).toBe(200);
    const blocked = await run(req());
    expect([blocked.status, blocked.headers.get("Retry-After")]).toEqual([429, "42"]);
    expect(acted).toHaveLength(1);
  });
  it("can't be dodged by spoofing X-Forwarded-For when Cloudflare names the caller", () => {
    expect(clientIp(req({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }))).toBe("1.1.1.1");
  });
});
