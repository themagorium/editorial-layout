import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import EditionEmailManager from "@/components/admin/EditionEmailManager";

const hero = (title: string) => ({ id: title, title, subtitle: "", excerpt: "A line about this story.", edition: "2026-12" }) as any;
async function render() {
  const el = document.createElement("div"); document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(<EditionEmailManager heroes={[hero("Guggenheim Abu Dhabi")]} articles={[]} liveEditions={["2026-11", "2026-12"]} />));
  return { el, root };
}
const values = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input,textarea")].map((i) => i.value).join("\n");

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ ok: true, activeSubscribers: 1, alreadySent: 0, stillToSend: 1 })));
});

it("ignores an old automatically saved letter and does not save an untouched one", async () => {
  localStorage.setItem("magorium_edition_letter_2026-12", JSON.stringify({ intro: "Old letter", features: [], picks: [] }));
  const { el } = await render();
  expect(values(el)).toContain("Best regards,");
  expect(values(el)).toContain("Wishing you and your families");
  expect(values(el)).not.toContain("Old letter");
  expect(localStorage.getItem("magorium_edition_letter_v2_2026-12")).toBeNull();
});

it("opens on December even when January is being drafted, and fills in once stories load", async () => {
  const el = document.createElement("div"); document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(<EditionEmailManager heroes={[]} articles={[]} liveEditions={[]} />));
  await act(async () => root.render(<EditionEmailManager heroes={[{ ...hero("January story"), edition: "2027-01" }, hero("Guggenheim Abu Dhabi")]} articles={[]} liveEditions={["2026-11", "2026-12"]} />));
  expect(el.querySelector("h3")!.textContent).toContain("December 2026");
  expect(values(el)).toContain("Guggenheim Abu Dhabi");
  expect(values(el)).toContain("Best regards,");
  expect(values(el)).not.toContain("January story");
});

it("keeps edits she makes", async () => {
  const { el, root } = await render();
  const box = el.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "My own opening.");
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => root.unmount());
  expect(values((await render()).el)).toContain("My own opening.");
});
