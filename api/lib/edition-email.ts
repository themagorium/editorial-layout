// The "latest edition" email sent to subscribers when a new edition goes live.
// Same design as the welcome email (welcome-email.ts): Georgia masthead and
// headline, Helvetica 11pt text, indigo #262065 and gold #DBB870, warm stone
// grey footer. Wording approved by Millie, Dec 2026.

import { withDarkMode } from "./email-dark-mode.js";

/** Raise this when the email design changes: an admin page left open on an older
 *  design is then told to refresh instead of sending an outdated letter. */
export const LETTER_VERSION = 3;

export type EditionStory = { title: string; blurb: string };

export type EditionLetter = {
  subject: string;
  preview: string; // inbox preview line
  heading: string;
  intro: string;
  features: EditionStory[];
  picks: EditionStory[];
  buttonLabel: string;
  url: string;
  /** Optional "In case you missed it" link to the previous edition. */
  missed?: { label: string; text: string; url: string } | null;
  /** Optional "Browse the archive" link. */
  archiveUrl?: string | null;
  /** Optional greeting, centered above the sign-off. */
  closing?: string | null;
  /** Sign-off above the signature; "With warm regards," when empty. */
  signoff?: string | null;
  /** Deep gold sign-off, signature and name, with the footer in indigo. */
  goldSignature?: boolean;
};

/** The letter for the November 2026 edition, as approved on Dec 2, 2026. */
export const NOVEMBER_2026_LETTER: EditionLetter = {
  subject: "The Magorium's Latest Edition Just Dropped",
  preview: "SailGP's new champions, COP31 in Antalya and a night of renewal on the Great Barrier Reef.",
  heading: "The Magorium's Latest Edition just dropped.",
  intro: "As the year draws to a close, this edition travels from the Gulf to the Coral Sea, and from the climate negotiations to the auction room.",
  features: [
    { title: "SailGP Abu Dhabi: The Triumph of Artemis", blurb: "In its inaugural campaign, Sweden's Artemis Racing claims the US$2 million Rolex SailGP Championship, closing an extraordinary season of international sailing." },
    { title: "COP31: The Price of Climate Commitments", blurb: "Ten years after the Paris Agreement entered into force, the world convened in Antalya to confront the financial, political and industrial realities of a changing planet." },
    { title: "The Great Barrier Reef: A Night of Renewal", blurb: "Beneath Australia's eastern coastline, one of nature's most extraordinary events holds particular significance for the future of the world's largest coral reef system." },
  ],
  picks: [
    { title: "Mexico City: The Coronation of a Champion.", blurb: "At 20, Kimi Antonelli becomes the youngest world champion in Formula 1 history." },
    { title: "The Blaquier-Arrieta Collection.", blurb: "A century of masterpieces and a $412 million evening at Sotheby's New York." },
    { title: "The Davis Cup: Beyond Individual Glory.", blurb: "Italy's fourth consecutive triumph in Bologna." },
    { title: "The Future of Human Life.", blurb: "The final part of our four-part series on longevity." },
  ],
  buttonLabel: "Read the Latest Edition",
  url: "https://www.themagorium.com/",
};

function missedBlock(l: EditionLetter): string {
  if (!l.missed && !l.archiveUrl) return "";
  const m = l.missed;
  return `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 26px;border-top:1px solid #e6e2da;">
                <tr><td style="padding:18px 0 0;font-family:Helvetica,Arial,sans-serif;font-size:11pt;line-height:1.55;color:#1f1d2b;">
                  <p style="margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:11pt;letter-spacing:1px;color:#262065;">IN CASE YOU MISSED IT</p>${m ? `
                  <p style="margin:0 0 6px;"><strong style="color:#262065;">${esc(m.label)}</strong>${m.text ? `: ${esc(m.text)}` : ""}</p>
                  <p style="margin:0 0 6px;"><a href="${esc(m.url)}" style="color:#262065;text-decoration:underline;">Read ${esc(m.label)} &rarr;</a></p>` : ""}${l.archiveUrl ? `
                  <p style="margin:0;"><a href="${esc(l.archiveUrl)}" style="color:#8a847a;text-decoration:underline;">Browse the archive</a></p>` : ""}
                </td></tr>
              </table>`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const DEFAULT_SIGNOFF = "With warm regards,";

export function editionHtml(l: EditionLetter, unsubscribeUrl: string): string {
  const gold = l.goldSignature === true;
  const signColor = gold ? "#8f6a0e" : "#262065"; // deep gold, still readable on white
  const lineColor = gold ? "color:#8f6a0e;" : "";
  const footColor = gold ? "#262065" : "#8a847a"; // indigo footer under a gold signature
  // Each feature: a short gold rule, a Georgia headline, then a quieter line of text.
  const feature = (s: EditionStory) => `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 30px;">
                <tr><td style="padding:0 0 12px;"><div style="width:36px;height:1px;background:#dbb870;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
                <tr><td style="padding:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:16pt;line-height:1.25;color:#262065;">${esc(s.title)}</td></tr>
                <tr><td style="font-family:Helvetica,Arial,sans-serif;font-size:10.5pt;line-height:1.6;color:#55526a;">${esc(s.blurb)}</td></tr>
              </table>`;
  const pick = (s: EditionStory) => `
                <tr>
                  <td valign="top" style="padding:0 10px 10px 0;color:#dbb870;font-family:Georgia,'Times New Roman',serif;">&#9670;</td>
                  <td style="padding:0 0 12px;font-family:Helvetica,Arial,sans-serif;font-size:10.5pt;line-height:1.6;color:#55526a;"><span style="font-family:Georgia,'Times New Roman',serif;font-size:12pt;color:#262065;">${esc(s.title)}</span> ${esc(s.blurb)}</td>
                </tr>`;
  return withDarkMode(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(l.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f2ee;">
  <!-- Preview text shown in the inbox list -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(l.preview)}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f2ee;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;">

          <!-- Masthead -->
          <tr>
            <td align="center" style="background:#262065;padding:16px 24px 13px;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:18pt;line-height:1.1;letter-spacing:2px;font-weight:normal;">
                <span style="color:#ffffff;">THE </span><span style="color:#dbb870;">MAGORIUM</span>
              </div>
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:8.5pt;letter-spacing:3px;color:#dbb870;padding-top:6px;">WHERE CURATED BECOMES LEGEND</div>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:36px 40px 8px;font-family:Helvetica,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#1f1d2b;">
              <p style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:17pt;line-height:1.3;color:#262065;font-weight:normal;">${esc(l.heading)}</p>

              <p style="margin:0 0 32px;">${esc(l.intro)}</p>
${l.features.map(feature).join("")}

              <p style="margin:6px 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:11pt;letter-spacing:1px;color:#262065;">ALSO IN THIS EDITION, OUR EDITOR'S PICKS</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">${l.picks.map(pick).join("")}
              </table>

              <!-- Button -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 30px;">
                <tr>
                  <td style="background:#262065;border-radius:3px;">
                    <a href="${esc(l.url)}" style="display:inline-block;padding:13px 28px;font-family:Helvetica,Arial,sans-serif;font-size:11pt;color:#dbb870;text-decoration:none;letter-spacing:1px;">${esc(l.buttonLabel)}</a>
                  </td>
                </tr>
              </table>
${missedBlock(l)}${l.closing?.trim() ? `
              <p align="center" style="margin:10px auto 36px;max-width:500px;text-align:center;font-family:Georgia,'Times New Roman',serif;font-size:18pt;font-weight:bold;line-height:1.4;color:#0b5d3b;">${esc(l.closing.trim())}</p>` : ""}

              <p style="margin:0 0 4px;${lineColor}">${esc(l.signoff?.trim() || DEFAULT_SIGNOFF)}</p>
              <img src="https://www.themagorium.com/email/${gold ? "signature-millie-gold.png" : "signature-millie-v2.png"}" width="140" height="103" alt="Millie" style="display:block;width:140px;height:auto;margin:0 0 6px -6px;border:0;outline:none;text-decoration:none;">
              <p style="margin:0;font-weight:bold;color:${signColor};">Millie Sealana</p>
              <p style="margin:0;${lineColor}">Editor-in-Chief</p>
              <p style="margin:0 0 32px;white-space:nowrap;${lineColor}">The&nbsp;Magorium</p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 40px 30px;border-top:1px solid #e6e2da;font-family:Helvetica,Arial,sans-serif;font-size:11pt;line-height:1.5;color:${footColor};">
              <p style="margin:0 0 8px;">You're receiving this email because you subscribed at <a href="https://www.themagorium.com/" style="color:${footColor};">themagorium.com</a>.</p>
              <p style="margin:0;white-space:nowrap;">The&nbsp;Magorium</p>
              <p style="margin:0 0 8px;white-space:nowrap;">San&nbsp;Francisco&nbsp;·&nbsp;New&nbsp;York&nbsp;·&nbsp;Zürich</p>
              <p style="margin:0;"><a href="${unsubscribeUrl}" style="color:#262065;text-decoration:underline;">Unsubscribe</a></p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`);
}

export function editionText(l: EditionLetter, unsubscribeUrl: string): string {
  return [
    l.heading,
    "",
    l.intro,
    "",
    ...l.features.flatMap((s) => [s.title, s.blurb, ""]),
    "Also in this edition, our Editor's Picks:",
    ...l.picks.map((s) => `- ${s.title} ${s.blurb}`),
    "",
    ...(l.missed || l.archiveUrl ? ["In case you missed it:", ...(l.missed ? [`${l.missed.label}${l.missed.text ? `: ${l.missed.text}` : ""}`, `Read ${l.missed.label}: ${l.missed.url}`] : []), ...(l.archiveUrl ? [`Browse the archive: ${l.archiveUrl}`] : []), ""] : []),
    `${l.buttonLabel}: ${l.url}`,
    "",
    ...(l.closing?.trim() ? [l.closing.trim(), ""] : []),
    l.signoff?.trim() || DEFAULT_SIGNOFF,
    "",
    "Millie Sealana",
    "Editor-in-Chief",
    "The Magorium",
    "",
    "--",
    "You're receiving this email because you subscribed at themagorium.com.",
    "The Magorium",
    "San Francisco · New York · Zürich",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");
}

/** Validates a letter sent from the admin; returns an error message or null. */
export function letterError(l: unknown): string | null {
  const x = l as Partial<EditionLetter> | null;
  if (!x || typeof x !== "object") return "Missing letter.";
  for (const k of ["subject", "preview", "heading", "intro", "buttonLabel", "url"] as const) {
    if (typeof x[k] !== "string" || !x[k]!.trim()) return `Letter is missing "${k}".`;
  }
  if (!/^https:\/\/(www\.)?themagorium\.com\//.test(x.url as string)) return "The button must link to themagorium.com.";
  if (x.signoff != null && typeof x.signoff !== "string") return "The sign-off must be text.";
  if (x.closing != null && typeof x.closing !== "string") return "The closing greeting must be text.";
  const okList = (v: unknown) => Array.isArray(v) && v.every((s) => s && typeof s.title === "string" && typeof s.blurb === "string");
  if (!okList(x.features) || !(x.features as unknown[]).length) return "Letter needs at least one feature.";
  if (!okList(x.picks)) return "Editor's Picks are malformed.";
  const site = /^https:\/\/(www\.)?themagorium\.com\//;
  if (x.missed) {
    if (typeof x.missed.label !== "string" || !x.missed.label.trim() || typeof x.missed.url !== "string" || !site.test(x.missed.url)) return "The 'In case you missed it' link must have a label and point to themagorium.com.";
  }
  if (x.archiveUrl && (typeof x.archiveUrl !== "string" || !site.test(x.archiveUrl))) return "The archive link must point to themagorium.com.";
  return null;
}
