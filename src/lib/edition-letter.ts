import type { HeroItem, Article } from "@/lib/content-store";

/** "2026-10" -> "October" (kept here so this module has no heavy imports). */
function monthName(edition: string): string {
  const [y, m] = edition.split("-").map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString("en-US", { month: "long" });
}
import type { EditionLetter, EditionStory } from "../../api/lib/edition-email";

// Builds the default "latest edition" letter from an edition's stories.

export const SITE = "https://www.themagorium.com";
export const DRAFT_KEY = (edition: string) => `magorium_edition_letter_${edition}`;

const DECEMBER_CLOSING = "Wishing you and your families a wonderful holiday season and our best wishes for 2027.";
const EARLIER_DECEMBER_CLOSING = "Happy Holidays and all our best wishes for 2027!";

export function clean(text: string | undefined): string {
  return (text || "")
    .replace(/[*_#>`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function firstSentence(text: string | undefined, max = 240): string {
  const t = clean(text);
  if (!t) return "";
  const m = t.match(/^(.{20,}?[.!?])(\s|$)/);
  const s = m ? m[1] : t;
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[,;:\s]+$/, "")}…`;
}

/** Turns an ALL-CAPS headline into Title Case; leaves mixed case alone. */
export function tidyTitle(text: string): string {
  const t = clean(text);
  if (t !== t.toUpperCase()) return t;
  const small = new Set(["a", "an", "and", "at", "by", "for", "in", "of", "on", "or", "the", "to", "vs"]);
  const words = t.toLowerCase().split(" ");
  return words.map((w, i) => {
    const prev = words[i - 1] || "";
    const afterBreak = i === 0 || /^[|=/—–:-]+$/.test(prev) || /:$/.test(prev);
    return !afterBreak && small.has(w) ? w : w.replace(/^(\p{L})/u, (c) => c.toUpperCase());
  }).join(" ")
    .replace(/\b(Imf|Un|Cop\d*|F1|Us|Uk|Ss\d+|Aw\d+|Fw\d+)\b/g, (m) => m.toUpperCase())
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix)\b/g, (m) => m.toUpperCase());
}

export function listTitles(titles: string[]): string {
  const t = titles.filter(Boolean);
  if (t.length <= 1) return t.join("");
  return `${t.slice(0, -1).join(", ")} and ${t[t.length - 1]}`;
}

export function buildLetter(edition: string, heroes: HeroItem[], articles: Article[], liveEditions: string[], isLatest: boolean): EditionLetter {
  const hs = heroes.filter((h) => h.edition === edition);
  const as = articles.filter((a) => a.edition === edition);
  const features: EditionStory[] = hs.slice(0, 3).map((h) => ({ title: tidyTitle(h.title), blurb: firstSentence(h.excerpt || h.subtitle) }));
  const picks: EditionStory[] = as.slice(0, 4).map((a) => {
    const title = tidyTitle(a.title).replace(/[.:]?$/, ".");
    return { title, blurb: firstSentence(a.excerpt) };
  });
  const previous = liveEditions.filter((e) => e < edition).sort().reverse()[0];
  const prevHeroes = previous ? heroes.filter((h) => h.edition === previous).slice(0, 3).map((h) => tidyTitle(h.title).split(/\s*[:=]\s*/)[0].replace(/\s*\|\s*/g, " & ").trim()) : [];
  const leadNames = features.map((f) => f.title.split(":")[0].trim());
  const letter: EditionLetter = {
    subject: "The Magorium's Latest Edition Just Dropped",
    preview: leadNames.length ? `${listTitles(leadNames)}, now live.` : "The new edition is now live.",
    heading: "The Magorium's Latest Edition just dropped.",
    intro: "",
    features,
    picks,
    buttonLabel: "Read the Latest Edition",
    url: isLatest ? `${SITE}/` : `${SITE}/archive/${edition}`,
    missed: previous ? { label: `The ${monthName(previous)} Edition`, text: listTitles(prevHeroes), url: `${SITE}/archive/${previous}` } : null,
    archiveUrl: `${SITE}/archive`,
  };
  if (edition === "2026-12") {
    letter.preview = "The Guggenheim Abu Dhabi opens, CHI Geneva turns 100 and the Nobel Prizes mark 125 years.";
    letter.intro = "As the year comes to a close, our December edition travels from Abu Dhabi to Geneva, Stockholm and Oslo, celebrating a museum two decades in the making, a century in the saddle and 125 years of the Nobel Prizes.";
    letter.closing = DECEMBER_CLOSING;
    letter.signoff = "Best regards,";
    letter.goldSignature = true;
    letter.picks = letter.picks.map((p) => p.title.startsWith("The Inference Economy")
      ? { title: "The Inference Economy.", blurb: "The global AI economy enters 2027 amid unprecedented investment and industrial transformation." }
      : p);
  }
  return letter;
}

export function loadDraft(edition: string): EditionLetter | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY(edition));
    if (!raw) return null;
    const draft = JSON.parse(raw) as EditionLetter;
    // Drafts saved while the December greeting was still in the opening line.
    if (edition === "2026-12" && draft.closing === undefined) {
      draft.intro = (draft.intro || "")
        .replace("We wish you and your loved ones a wonderful holiday season.", "")
        .replace(EARLIER_DECEMBER_CLOSING, "").trim();
      draft.closing = DECEMBER_CLOSING;
    }
    if (edition === "2026-12" && draft.closing === EARLIER_DECEMBER_CLOSING) draft.closing = DECEMBER_CLOSING;
    if (edition === "2026-12" && draft.signoff === undefined) {
      draft.signoff = "Best regards,";
      draft.goldSignature = true;
    }
    return draft;
  } catch {
    return null;
  }
}

export function saveDraft(edition: string, letter: EditionLetter) {
  try { localStorage.setItem(DRAFT_KEY(edition), JSON.stringify(letter)); } catch { /* storage unavailable */ }
}

