import { expect, it, vi } from "vitest";
import handler from "../../api/seo-history";

const story = (id: string, title: string) => ({ id, title, subtitle: "A real line", excerpt: "A real line of text", author: "Millie Sealana", date: "2026-12-21", category: "Travel", imageUrl: "https://x.test/photo.jpg", body: [] });
async function page(query: Record<string, string>) {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("list=editions")) return new Response(JSON.stringify({ editions: ["2026-12", "2026-11"] }));
    const dec = url.includes("2026-12");
    return new Response(JSON.stringify({ content: { heroes: [story(dec ? "h12" : "h11", dec ? "Guggenheim Abu Dhabi" : "SailGP")], articles: dec ? [story("a12", "The Magorium Conversations")] : [] } }));
  });
  let html = "";
  const res: any = { status: () => res, setHeader: () => res, send: (h: string) => { html = h; }, json: (j: unknown) => { html = JSON.stringify(j); } };
  await handler({ query } as any, res);
  return html;
}
const meta = (h: string, p: string) => h.match(new RegExp(`property="${p}" content="([^"]*)"`))?.[1];

it("previews an edition with the M, its name and its lead stories", async () => {
  const h = await page({ edition: "2026-12" });
  expect(meta(h, "og:image")).toMatch(/\/og-image\.png/);
  expect(meta(h, "og:title")).toBe("The Magorium | The December 2026 Edition");
  expect(meta(h, "og:description")).toContain("Guggenheim Abu Dhabi");
  expect(meta(h, "og:url")).toBe("https://www.themagorium.com/archive/2026-12");
  expect(h).not.toContain("SailGP");
});
it("keeps the full archive page, with the M", async () => {
  for (const q of [{}, { edition: "<script>" }]) {
    const h = await page(q as any);
    expect(meta(h, "og:image")).toMatch(/\/og-image\.png/);
    expect(h).toContain("SailGP"); expect(h).not.toContain("<script>\"");
  }
});
