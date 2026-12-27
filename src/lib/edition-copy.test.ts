import { beforeEach, describe, expect, it, vi } from "vitest";

const { store } = vi.hoisted(() => ({ store: new Map<string, Record<string, unknown>>() }));
vi.mock("@vercel/kv", () => ({ kv: {
  hscan: async (k: string) => ["0", Object.entries(store.get(k) || {}).flat()],
  hset: async (k: string, v: Record<string, unknown>) => { store.set(k, { ...(store.get(k) || {}), ...v }); },
} }));
vi.mock("../../api/lib/admin-auth-store.js", () => ({ isAdminRequest: async () => true }));
vi.mock("../../api/lib/unsubscribe-token.js", () => ({ unsubscribeUrl: async (e: string) => `https://x.test/u?e=${e}` }));

import handler from "../../api/subscribe";
import { LETTER_VERSION, NOVEMBER_2026_LETTER } from "../../api/lib/edition-email";

const MILLIE = "millie@themagorium.com";
let mail: string[] = [];
let failCopy = false;

async function send(extra: Record<string, unknown> = {}) {
  let out: any;
  const res: any = { setHeader() {}, status() { return res; }, json(v: unknown) { out = v; return res; }, end() {} };
  await handler({ method: "POST", headers: {}, query: {}, body: { action: "edition-send", editionId: "2026-12", confirm: "SEND", ...extra } } as any, res);
  return out;
}
const list = (...emails: string[]) => store.set("magorium:subscribers:v1", Object.fromEntries(emails.map((e) => [e, JSON.stringify({ email: e })])));

describe("edition email copy to Millie", () => {
  beforeEach(() => {
    store.clear(); mail = []; failCopy = false;
    process.env.KV_REST_API_URL = "x"; process.env.KV_REST_API_TOKEN = "x"; process.env.RESEND_API_KEY = "x";
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      const b = JSON.parse(init.body);
      if (!String(url).endsWith("/batch") && failCopy) return new Response("no", { status: 500 });
      for (const m of Array.isArray(b) ? b : [b]) mail.push(...m.to);
      return new Response("{}", { status: 200 });
    });
  });
  it("sends her one copy, and none on a repeat", async () => {
    list("a@x.com", "b@x.com");
    expect((await send()).sent).toBe(2);
    expect(mail.sort()).toEqual(["a@x.com", "b@x.com", MILLIE].sort());
    await send();
    list("a@x.com", "b@x.com", "c@x.com");
    await send();
    expect(mail.filter((m) => m === MILLIE)).toHaveLength(1);
    expect(mail).toHaveLength(4);
  });
  it("refuses a letter from an out-of-date admin page", async () => {
    list("a@x.com");
    const r = await send({ letter: NOVEMBER_2026_LETTER });
    expect(r.ok).toBe(false); expect(r.error).toMatch(/Refresh/); expect(mail).toHaveLength(0);
    expect((await send({ letter: NOVEMBER_2026_LETTER, letterVersion: LETTER_VERSION })).ok).toBe(true);
  });
  it("does not double up when she is a subscriber", async () => {
    list("a@x.com", MILLIE);
    await send();
    expect(mail.filter((m) => m === MILLIE)).toHaveLength(1);
  });
  it("still reports success to subscribers if her copy fails", async () => {
    list("a@x.com"); failCopy = true;
    const r = await send();
    expect(r.ok).toBe(true); expect(r.copyError).toBeTruthy(); expect(mail).toEqual(["a@x.com"]);
  });
});
