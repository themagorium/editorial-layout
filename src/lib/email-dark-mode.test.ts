import { expect, it } from "vitest";
import { NOVEMBER_2026_LETTER, editionHtml } from "../../api/lib/edition-email";
import { welcomeHtml } from "../../api/lib/welcome-email";

const december = { ...NOVEMBER_2026_LETTER, closing: "Wishing you well.", signoff: "Best regards,", goldSignature: true };
it("gives every colored element a dark mode color", () => {
  for (const html of [editionHtml(december, "u"), editionHtml(NOVEMBER_2026_LETTER, "u"), welcomeHtml("u")]) {
    const body = html.slice(html.indexOf("<body"));
    for (const [tag] of body.matchAll(/<\w+[^>]*style="[^"]*(?:color|background):#[^"]*"[^>]*>/g)) expect(tag).toMatch(/class="[^"]*dm-/);
    expect(html).toContain('name="color-scheme" content="light dark"');
    expect(html).toContain("signature-millie-dark.png");
    expect(html.match(/dm-hide" src/g)).toHaveLength(1);
    expect(body).not.toContain("background:#ffffff");
  }
});
