import type { VercelRequest, VercelResponse } from "@vercel/node";
import { isAdminRequest } from "./lib/admin-auth-store.js";
import { buildXlsx } from "./lib/xlsx.js";
import { isSmtpConfigured, sendSmtp } from "./lib/smtp.js";
import { WELCOME_SUBJECT, welcomeHtml, welcomeText } from "./lib/welcome-email.js";
import { unsubscribeUrl } from "./lib/unsubscribe-token.js";
import { LETTER_VERSION, NOVEMBER_2026_LETTER, editionHtml, editionText, letterError, type EditionLetter } from "./lib/edition-email.js";

// Newsletter sign-ups from the "Stay in the Loop" box.
//
// POST { contact }  (public) — an email address
//   1. Saves the address in the database FIRST, so a sign-up is never lost
//      even if email delivery fails.
//   2. Emails the address to subscribe@themagorium.com (via Resend).
//
// GET  (admin only: x-admin-password or admin Bearer token)
//   Returns every subscriber, newest first. ?format=csv downloads a CSV.

const SUBSCRIBERS_KEY = "magorium:subscribers:v1"; // hash: email -> JSON record
const NOTIFY_TO = process.env.SUBSCRIBE_NOTIFY_TO || "subscribe@themagorium.com";
const DEFAULT_FROM = "The Magorium <subscribe@themagorium.com>";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?\d{7,15}$/;

/** Email (lower-cased) or phone (digits, optional leading +). */
function parseContact(raw: string): { kind: "email" | "phone"; value: string } | null {
  const v = raw.trim().slice(0, 255);
  if (EMAIL_RE.test(v)) return { kind: "email", value: v.toLowerCase() };
  const phone = v.replace(/[\s().\-\/]/g, "").replace(/^00/, "+");
  if (PHONE_RE.test(phone)) return { kind: "phone", value: phone };
  return null;
}
const RATE_LIMIT_PER_HOUR = 10;

type SubscriberRecord = {
  email: string; // empty for phone-only sign-ups
  phone?: string;
  createdAt: string;
  lastSeenAt: string;
  count: number;
  page?: string;
  notified: boolean;
  notifyError?: string;
  welcomeSentAt?: string;
  welcomeError?: string;
  unsubscribed?: boolean;
  unsubscribedAt?: string;
  notifiedVia?: string;
  lastWarnings?: string;
};

type Kv = {
  hget: <T>(key: string, field: string) => Promise<T | null>;
  hset: (key: string, value: Record<string, unknown>) => Promise<unknown>;
  hgetall: <T>(key: string) => Promise<Record<string, T> | null>;
  hdel: (key: string, ...fields: string[]) => Promise<number>;
  hscan: (key: string, cursor: string | number, opts?: { count?: number; match?: string }) => Promise<[string | number, unknown[]]>;
  incr: (key: string) => Promise<number>;
  expire: (key: string, seconds: number) => Promise<unknown>;
};

async function getKv(): Promise<Kv | null> {
  if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) return null;
  try {
    const mod = await import("@vercel/kv");
    return mod.kv as unknown as Kv;
  } catch {
    return null;
  }
}

/**
 * Reads a whole hash in pages of 1,000 (HSCAN) instead of one HGETALL, so the
 * list can grow to tens of thousands without hitting the database's
 * per-request size limit.
 */
async function readAll(kv: Kv, key: string): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  let cursor: string | number = 0;
  for (let i = 0; i < 1000; i++) {
    const [next, items] = await kv.hscan(key, cursor, { count: 1000 });
    for (let j = 0; j + 1 < items.length; j += 2) out[String(items[j])] = items[j + 1];
    cursor = next;
    if (String(next) === "0") break;
  }
  return out;
}

async function allSubscribers(kv: Kv): Promise<SubscriberRecord[]> {
  return Object.values(await readAll(kv, SUBSCRIBERS_KEY)).map(parseRecord).filter((r): r is SubscriberRecord => Boolean(r));
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) || "";
}

function parseRecord(raw: unknown): SubscriberRecord | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    try { return JSON.parse(raw) as SubscriberRecord; } catch { return null; }
  }
  return raw as SubscriberRecord;
}


function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

function buildMessage(email: string, page: string, when: string, isRepeat: boolean, to: string) {
  const subject = `${to === NOTIFY_TO ? "" : "[for subscribe@] "}${isRepeat ? "Repeat sign-up" : "New subscriber"}: ${email}`;
  const html = `
    <div style="font-family:Georgia,serif;color:#1f1a4d">
      <h2 style="margin:0 0 12px">${isRepeat ? "Repeat sign-up" : "New Magorium subscriber"}</h2>
      <p style="font-size:16px;margin:0 0 6px"><strong>${email.includes("@") ? "Email" : "Phone"}:</strong> <a href="${email.includes("@") ? "mailto:" : "tel:"}${escapeHtml(email)}">${escapeHtml(email)}</a></p>
      <p style="font-size:14px;margin:0 0 6px"><strong>Signed up:</strong> ${escapeHtml(when)}</p>
      ${page ? `<p style="font-size:14px;margin:0 0 6px"><strong>Page:</strong> ${escapeHtml(page)}</p>` : ""}
      <p style="font-size:12px;color:#666;margin-top:18px">Every subscriber is also saved in the Magorium admin under Subscribers.</p>
    </div>`;
  const text = `${subject}\n\n${email.includes("@") ? "Email" : "Phone"}: ${email}\nSigned up: ${when}${page ? `\nPage: ${page}` : ""}\n\nEvery subscriber is also saved in the Magorium admin under Subscribers.`;
  return { subject, html, text };
}

async function sendResend(from: string, email: string, page: string, when: string, isRepeat: boolean, to: string = NOTIFY_TO) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "RESEND_API_KEY is not set." };
  const { subject, html, text } = buildMessage(email, page, when, isRepeat, to);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], ...(email.includes("@") ? { reply_to: email } : {}), subject, html, text }),
    });
    if (response.ok) return { ok: true as const };
    const body = await response.text().catch(() => "");
    return { ok: false as const, error: `Resend ${response.status}: ${body.slice(0, 300)}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Email request failed." };
  }
}

async function notify(email: string, page: string, when: string, isRepeat: boolean) {
  const configuredFrom = (process.env.SUBSCRIBE_FROM_EMAIL || process.env.ADMIN_RESET_FROM_EMAIL || "").trim();
  const from = configuredFrom || DEFAULT_FROM;
  const errors: string[] = [];
  // 1) Preferred: the Magorium's own mail server (GoDaddy), straight to subscribe@.
  if (isSmtpConfigured()) {
    const { subject, html, text } = buildMessage(email, page, when, isRepeat, NOTIFY_TO);
    const smtp = await sendSmtp({ from: `The Magorium <${process.env.SMTP_USER}>`, to: NOTIFY_TO, replyTo: email.includes("@") ? email : undefined, subject, html, text });
    if (smtp.ok) return { ok: true as const, via: "smtp" };
    else errors.push((smtp as { error: string }).error);
  }
  // 2) Resend.
  const senders = Array.from(new Set([from, DEFAULT_FROM]));
  for (const sender of senders) {
    const result = await sendResend(sender, email, page, when, isRepeat);
    if (result.ok) return { ok: true as const, via: sender };
    errors.push(result.error || "unknown error");
  }
  return { ok: false as const, error: errors.join(" | ") };
}


/** Returns null on success, or the error text. */
async function sendWelcomeViaResend(m: { from: string; to: string; replyTo: string; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<string | null> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return "RESEND_API_KEY is not set.";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: m.from, to: [m.to], reply_to: m.replyTo, subject: m.subject, html: m.html, text: m.text, headers: m.headers }),
    });
    if (response.ok) return null;
    return `Resend ${response.status}: ${(await response.text().catch(() => "")).slice(0, 300)}`;
  } catch (error) {
    return error instanceof Error ? error.message : "Resend request failed.";
  }
}

const canSendWelcome = () => Boolean(process.env.RESEND_API_KEY) || isSmtpConfigured();

/** Sends the welcome email to one subscriber and records the result. */
async function sendWelcome(kv: Kv | null, field: string, email: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const unsubUrl = await unsubscribeUrl(email);
    const message = {
      from: DEFAULT_FROM,
      to: email,
      replyTo: NOTIFY_TO,
      subject: WELCOME_SUBJECT,
      html: welcomeHtml(unsubUrl),
      text: welcomeText(unsubUrl),
      headers: { "List-Unsubscribe": `<${unsubUrl}>, <mailto:${NOTIFY_TO}?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    };
    // Resend first: it signs with DKIM for themagorium.com, so the email passes the
    // domain's DMARC policy and reaches the inbox. The GoDaddy server (no DKIM) is
    // only a fallback, because its mail is quarantined to spam by that policy.
    let welcome: { ok: true } | { ok: false; error: string } = { ok: false, error: "No mail service is configured." };
    const resendError = await sendWelcomeViaResend(message);
    if (!resendError) welcome = { ok: true };
    else if (isSmtpConfigured()) {
      const smtp = await sendSmtp(message);
      welcome = smtp.ok ? { ok: true } : { ok: false, error: `${resendError} | ${(smtp as { error: string }).error}` };
    } else welcome = { ok: false, error: resendError };
    const error = welcome.ok ? undefined : (welcome as { error: string }).error;
    if (kv) {
      const current = parseRecord(await kv.hget<unknown>(SUBSCRIBERS_KEY, field));
      if (current) {
        await kv.hset(SUBSCRIBERS_KEY, {
          [field]: JSON.stringify({ ...current, ...(welcome.ok ? { welcomeSentAt: new Date().toISOString(), welcomeError: undefined } : { welcomeError: error }) }),
        });
      }
    }
    if (!welcome.ok) console.error("[subscribe] welcome email failed", error);
    return welcome.ok ? { ok: true } : { ok: false, error };
  } catch (e) {
    console.error("[subscribe] welcome email failed", e);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

const EDITION_SENDS_KEY = "magorium:edition-sends:v1"; // per edition: "<key>:<editionId>" hash of email -> sent time
const EDITION_COPY_TO = "millie@themagorium.com"; // always receives a copy of every edition email
const EDITION_BATCH_MAX = 100; // Resend's batch limit

function listUnsubscribeHeaders(u: string): Record<string, string> {
  return { "List-Unsubscribe": `<${u}>, <mailto:${NOTIFY_TO}?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

const WELCOME_BATCH_MAX = 40; // keeps each run inside the function time limit and Resend's rate limit

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  const kv = await getKv();

  if (req.method === "GET") {
    if (!(await isAdminRequest(req))) { res.status(401).json({ ok: false, error: "Unauthorized." }); return; }
    if (!kv) { res.status(503).json({ ok: false, error: "Database is not configured." }); return; }
    const subscribers = (await allSubscribers(kv)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    if (first(req.query?.format as string | string[]).toLowerCase() === "xlsx") {
      const rows = [
        ["Email", "Phone", "Status", "Welcome email sent", "Signed up", "Last sign-up", "Times signed up", "Page", "Emailed to subscribe inbox"],
        ...subscribers.map((s) => [s.email, s.phone || "", s.unsubscribed ? "Unsubscribed" : "Subscribed", s.welcomeSentAt ? new Date(s.welcomeSentAt) : s.email ? (s.welcomeError ? "Failed" : "Not sent") : "—", new Date(s.createdAt), new Date(s.lastSeenAt), s.count || 1, s.page || "", s.notified ? "Yes" : "No"]),
      ];
      const buffer = buildXlsx("Subscribers", rows, [38, 20, 16, 16, 22, 22, 16, 36, 26]);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="magorium-subscribers.xlsx"`);
      res.status(200).send(buffer);
      return;
    }
    if (first(req.query?.format as string | string[]).toLowerCase() === "csv") {
      const rows = [["email", "phone", "status", "signed_up", "last_signup", "signups", "page", "emailed_to_subscribe_inbox"],
        ...subscribers.map((s) => [s.email, s.phone || "", s.unsubscribed ? "unsubscribed" : "subscribed", s.createdAt, s.lastSeenAt, String(s.count), s.page || "", s.notified ? "yes" : "no"])];
      const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="magorium-subscribers.csv"`);
      res.status(200).send(csv);
      return;
    }
    // JSON list for the admin, one page at a time (?page=1&limit=50&q=search).
    const q = first(req.query?.q as string | string[]).trim().toLowerCase();
    const limit = Math.min(Math.max(parseInt(first(req.query?.limit as string | string[]) || "50", 10) || 50, 1), 500);
    const matching = q ? subscribers.filter((r) => `${r.email} ${r.phone || ""} ${r.page || ""}`.toLowerCase().includes(q)) : subscribers;
    const pages = Math.max(1, Math.ceil(matching.length / limit));
    const page = Math.min(Math.max(parseInt(first(req.query?.page as string | string[]) || "1", 10) || 1, 1), pages);
    const emails = subscribers.filter((r) => r.email);
    res.status(200).json({
      ok: true,
      count: subscribers.length,
      totals: {
        all: subscribers.length,
        subscribed: emails.filter((r) => !r.unsubscribed).length,
        unsubscribed: emails.filter((r) => r.unsubscribed).length,
        phone: subscribers.length - emails.length,
        welcomeSent: emails.filter((r) => r.welcomeSentAt).length,
      },
      matching: matching.length,
      page,
      pages,
      limit,
      subscribers: matching.slice((page - 1) * limit, page * limit),
    });
    return;
  }

  // Admin: permanently delete one subscriber. Body/query: { email } or { phone }.
  if (req.method === "DELETE") {
    if (!(await isAdminRequest(req))) { res.status(401).json({ ok: false, error: "Unauthorized." }); return; }
    if (!kv) { res.status(503).json({ ok: false, error: "Database is not configured." }); return; }
    const del = (typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body) || {};
    const delEmail = String(del.email ?? first(req.query?.email as string | string[]) ?? "").trim().toLowerCase();
    const delPhone = String(del.phone ?? first(req.query?.phone as string | string[]) ?? "").trim();
    const delField = delEmail ? delEmail : delPhone ? `phone:${delPhone}` : "";
    if (!delField) { res.status(400).json({ ok: false, error: "Say which subscriber to delete." }); return; }
    const removed = await kv.hdel(SUBSCRIBERS_KEY, delField);
    if (!removed) { res.status(404).json({ ok: false, error: "That subscriber is not in the list." }); return; }
    console.log("[subscribe] admin deleted a subscriber");
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Method not allowed." }); return; }

  const body = (typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body) || {};

  // Admin: send the welcome email to every email subscriber who never got one
  // (e.g. signed up before it existed). Never sends twice; skips unsubscribed.
  if (body.action === "send-pending-welcomes") {
    if (!(await isAdminRequest(req))) { res.status(401).json({ ok: false, error: "Unauthorized." }); return; }
    if (!kv) { res.status(503).json({ ok: false, error: "Database is not configured." }); return; }
    if (!canSendWelcome()) { res.status(503).json({ ok: false, error: "No mail service is configured." }); return; }
    const exclude = new Set((Array.isArray(body.exclude) ? body.exclude : []).map((e: unknown) => String(e).trim().toLowerCase()));
    const all = await readAll(kv, SUBSCRIBERS_KEY);
    const pending = Object.entries(all)
      .map(([f, raw]) => [f, parseRecord(raw)] as const)
      .filter((entry): entry is readonly [string, SubscriberRecord] => Boolean(entry[1]))
      .filter(([, r]) => r.email && !r.unsubscribed && !r.welcomeSentAt && !exclude.has(r.email))
      .sort((x, y) => (x[1].createdAt < y[1].createdAt ? -1 : 1));
    const batch = pending.slice(0, WELCOME_BATCH_MAX);
    const results: { email: string; ok: boolean; error?: string }[] = [];
    for (const [f, r] of batch) {
      if (results.length) await new Promise((done) => setTimeout(done, 600)); // stay under Resend's per-second limit
      results.push({ email: r.email, ...(await sendWelcome(kv, f, r.email)) });
    }
    res.status(200).json({ ok: true, sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok), remaining: pending.length - batch.length });
    return;
  }
  // ---- Admin: add subscribers by hand ------------------------------------
  // { action: "admin-add", emails: string[], consent: true, sendWelcome?: boolean }
  // New addresses are added; existing ones are left as they are; people who
  // unsubscribed are NOT re-added (their choice is respected).
  if (body.action === "admin-add") {
    if (!(await isAdminRequest(req))) { res.status(401).json({ ok: false, error: "Unauthorized." }); return; }
    if (!kv) { res.status(503).json({ ok: false, error: "Database is not configured." }); return; }
    if (body.consent !== true) { res.status(400).json({ ok: false, error: "Confirm these people agreed to receive The Magorium." }); return; }
    const raw: string[] = (Array.isArray(body.emails) ? body.emails : String(body.emails || "").split(/[\s,;]+/))
      .map((e: unknown) => String(e).trim().toLowerCase()).filter(Boolean);
    const unique = [...new Set(raw)].slice(0, 200);
    const result = { added: [] as string[], alreadySubscribed: [] as string[], unsubscribed: [] as string[], invalid: [] as string[], welcomeSent: 0, welcomeFailed: [] as string[] };
    const now = new Date().toISOString();
    for (const email of unique) {
      if (!EMAIL_RE.test(email)) { result.invalid.push(email); continue; }
      const existing = parseRecord(await kv.hget<unknown>(SUBSCRIBERS_KEY, email));
      if (existing && existing.unsubscribed) { result.unsubscribed.push(email); continue; }
      if (existing) { result.alreadySubscribed.push(email); continue; }
      const record: SubscriberRecord = { email, createdAt: now, lastSeenAt: now, count: 1, page: "Added by admin", notified: true };
      await kv.hset(SUBSCRIBERS_KEY, { [email]: JSON.stringify(record) });
      result.added.push(email);
    }
    if (body.sendWelcome && canSendWelcome()) {
      for (const email of result.added.slice(0, WELCOME_BATCH_MAX)) {
        if (result.welcomeSent || result.welcomeFailed.length) await new Promise((done) => setTimeout(done, 600));
        const w = await sendWelcome(kv, email, email);
        if (w.ok) result.welcomeSent++; else result.welcomeFailed.push(email);
      }
    }
    console.log(`[subscribe] admin added ${result.added.length} subscriber(s)`);
    res.status(200).json({ ok: true, ...result });
    return;
  }

  // ---- Edition email (admin only) ----------------------------------------
  // edition-status:  { action, editionId }            -> how many sent / still to send
  // edition-preview: { action, letter?, to? }          -> sends a [Preview] copy to the given
  //                                                       addresses (default millie@themagorium.com)
  // edition-send:    { action, editionId, confirm:"SEND", letter? }
  //                  -> sends to every active email subscriber who has not yet received
  //                     this edition; each send is recorded so nobody gets it twice.
  if (typeof body.action === "string" && body.action.startsWith("edition-")) {
    if (!(await isAdminRequest(req))) { res.status(401).json({ ok: false, error: "Unauthorized." }); return; }
    if (!kv) { res.status(503).json({ ok: false, error: "Database is not configured." }); return; }
    if (!process.env.RESEND_API_KEY) { res.status(503).json({ ok: false, error: "RESEND_API_KEY is not set." }); return; }
    if (body.letter && body.letterVersion !== LETTER_VERSION) {
      res.status(409).json({ ok: false, error: "This admin page is out of date, so nothing was sent. Refresh the page and try again." });
      return;
    }
    const letter: EditionLetter = body.letter ?? NOVEMBER_2026_LETTER;
    const bad = letterError(letter);
    if (bad) { res.status(400).json({ ok: false, error: bad }); return; }

    if (body.action === "edition-preview") {
      const to = (Array.isArray(body.to) && body.to.length ? body.to : ["millie@themagorium.com"])
        .map((e: unknown) => String(e).trim().toLowerCase()).filter((e: string) => EMAIL_RE.test(e)).slice(0, 5);
      if (!to.length) { res.status(400).json({ ok: false, error: "Give at least one valid preview address." }); return; }
      const results: { email: string; ok: boolean; error?: string }[] = [];
      for (const email of to) {
        if (results.length) await new Promise((done) => setTimeout(done, 600));
        const u = await unsubscribeUrl(email);
        const error = await sendWelcomeViaResend({ from: DEFAULT_FROM, to: email, replyTo: NOTIFY_TO, subject: `[Preview] ${letter.subject}`, html: editionHtml(letter, u), text: editionText(letter, u), headers: listUnsubscribeHeaders(u) });
        results.push(error ? { email, ok: false, error } : { email, ok: true });
      }
      res.status(200).json({ ok: true, preview: results });
      return;
    }

    const editionId = String(body.editionId || "").trim();
    if (!/^\d{4}-\d{2}$/.test(editionId)) { res.status(400).json({ ok: false, error: "editionId must look like 2026-11." }); return; }
    // "round" lets an edition be deliberately sent a second time (e.g. after a fix);
    // each round has its own record, so every round still reaches each person once.
    const round = /^[2-9]$/.test(String(body.round || "")) ? String(body.round) : "";
    const sendsKey = `${EDITION_SENDS_KEY}:${editionId}${round ? `:round${round}` : ""}`; // one hash per edition (and round): email -> sent time
    const sentNow = await readAll(kv, sendsKey);
    const sentSet = new Set<string>(Object.keys(sentNow));
    if (!round) {
      const legacy = await readAll(kv, EDITION_SENDS_KEY); // November 2026 was recorded as "<edition>|<email>"
      for (const k of Object.keys(legacy)) if (k.startsWith(`${editionId}|`)) sentSet.add(k.slice(editionId.length + 1));
    }
    const active = (await allSubscribers(kv)).filter((r) => r.email && !r.unsubscribed);
    const pending = active.filter((r) => !sentSet.has(r.email));
    const already = active.length - pending.length;

    if (body.action === "edition-status") {
      res.status(200).json({ ok: true, editionId, activeSubscribers: active.length, alreadySent: already, stillToSend: pending.length });
      return;
    }

    if (body.action === "edition-send") {
      if (body.confirm !== "SEND") { res.status(400).json({ ok: false, error: 'Add confirm: "SEND" to send to subscribers.' }); return; }
      // Send in batches of 100 (Resend's batch limit), recording each batch as it
      // goes, for up to ~40 seconds per request. The admin panel calls again
      // until nobody is left, so any list size is covered.
      const startedAt = Date.now();
      const delivered: string[] = [];
      let failure: string | undefined;
      for (let i = 0; i < pending.length && Date.now() - startedAt < 40_000; i += EDITION_BATCH_MAX) {
        const batch = pending.slice(i, i + EDITION_BATCH_MAX);
        if (i) await new Promise((done) => setTimeout(done, 600)); // stay under Resend's per-second limit
        const messages = await Promise.all(batch.map(async (r) => {
          const u = await unsubscribeUrl(r.email);
          return { from: DEFAULT_FROM, to: [r.email], reply_to: NOTIFY_TO, subject: letter.subject, html: editionHtml(letter, u), text: editionText(letter, u), headers: listUnsubscribeHeaders(u) };
        }));
        try {
          const response = await fetch("https://api.resend.com/emails/batch", {
            method: "POST",
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify(messages),
          });
          if (!response.ok) { failure = `Resend ${response.status}: ${(await response.text().catch(() => "")).slice(0, 300)}`; break; }
        } catch (error) { failure = error instanceof Error ? error.message : "Resend request failed."; break; }
        const now = new Date().toISOString();
        await kv.hset(sendsKey, Object.fromEntries(batch.map((r) => [r.email, now])));
        delivered.push(...batch.map((r) => r.email));
      }
      if (delivered.length) console.log(`[edition] ${editionId}: sent to ${delivered.length} subscribers`);
      if (failure) console.error("[edition] send failed", failure);
      // Millie always gets a copy, once per edition, even if she is not on the
      // subscriber list. A failed copy never blocks or repeats the subscriber send.
      const copyField = `copy:${EDITION_COPY_TO}`;
      const onList = active.some((r) => r.email === EDITION_COPY_TO);
      let copyError: string | undefined;
      if (delivered.length && !onList && !sentSet.has(copyField)) {
        await new Promise((done) => setTimeout(done, 600));
        const u = await unsubscribeUrl(EDITION_COPY_TO);
        copyError = (await sendWelcomeViaResend({ from: DEFAULT_FROM, to: EDITION_COPY_TO, replyTo: NOTIFY_TO, subject: letter.subject, html: editionHtml(letter, u), text: editionText(letter, u), headers: listUnsubscribeHeaders(u) })) || undefined;
        if (copyError) console.error("[edition] copy to Millie failed", copyError);
        else await kv.hset(sendsKey, { [copyField]: new Date().toISOString() });
      }
      res.status(failure ? 502 : 200).json({ ok: !failure, editionId, sent: delivered.length, alreadySent: already, remaining: pending.length - delivered.length, error: failure, copyError });
      return;
    }
    res.status(400).json({ ok: false, error: "Unknown edition action." });
    return;
  }

  // Honeypot: real visitors never fill this hidden field.
  if (typeof body.website === "string" && body.website.trim()) { res.status(200).json({ ok: true }); return; }
  const contact = parseContact(String(body.contact ?? body.email ?? ""));
  // Sign-ups are email only (phone sign-ups were retired Nov 2026; earlier phone records stay in the list).
  if (!contact || contact.kind !== "email") { res.status(400).json({ ok: false, error: "Please enter a valid email address." }); return; }
  // "email" below is the contact value (an email address or a phone number).
  const email = contact.value;
  const field = contact.kind === "email" ? email : `phone:${email}`;
  const page = String(body.page || "").slice(0, 300);
  const now = new Date();
  const when = now.toLocaleString("en-GB", { timeZone: "Europe/Zurich", dateStyle: "medium", timeStyle: "short" }) + " (Swiss time)";

  if (kv) {
    const ip = first(req.headers["x-forwarded-for"]).split(",")[0].trim() || "unknown";
    try {
      const rateKey = `magorium:subscribe-rate:${ip}`;
      const hits = await kv.incr(rateKey);
      if (hits === 1) await kv.expire(rateKey, 3600);
      if (hits > RATE_LIMIT_PER_HOUR) { res.status(429).json({ ok: false, error: "Too many attempts. Please try again later." }); return; }
    } catch { /* rate limiting is best-effort */ }
  }

  // 1) Save first.
  let existing: SubscriberRecord | null = null;
  let saved = false;
  if (kv) {
    try {
      existing = parseRecord(await kv.hget<unknown>(SUBSCRIBERS_KEY, field));
      const record: SubscriberRecord = existing
        ? { ...existing, lastSeenAt: now.toISOString(), count: (existing.count || 1) + 1, unsubscribed: false }
        : { email, createdAt: now.toISOString(), lastSeenAt: now.toISOString(), count: 1, page, notified: false };
      await kv.hset(SUBSCRIBERS_KEY, { [field]: JSON.stringify(record) });
      saved = true;
    } catch (error) {
      console.error("[subscribe] save failed", error);
    }
  }

  // 2) Email the subscribe inbox.
  const result = await notify(email, page, when, Boolean(existing));
  if (!result.ok) console.error("[subscribe] email failed", result.error);
  if (kv && saved) {
    try {
      const current = parseRecord(await kv.hget<unknown>(SUBSCRIBERS_KEY, field));
      if (current) {
        await kv.hset(SUBSCRIBERS_KEY, {
          [field]: JSON.stringify({ ...current, notified: current.notified || result.ok, notifiedVia: result.ok ? result.via : current.notifiedVia, lastWarnings: result.ok && "warnings" in result ? result.warnings : undefined, notifyError: result.ok ? undefined : result.error }),
        });
      }
    } catch { /* status flag only */ }
  }

  // 3) Welcome email to the subscriber: email sign-ups only, first time (or
  //    after they had unsubscribed), never twice.
  if (contact.kind === "email" && canSendWelcome() && (!existing || existing.unsubscribed || !existing.welcomeSentAt)) {
    await sendWelcome(kv && saved ? kv : null, field, email);
  }

  if (!saved && !result.ok) {
    res.status(500).json({ ok: false, error: "Sorry, we couldn't save your subscription. Please try again." });
    return;
  }
  res.status(200).json({ ok: true, saved, emailed: result.ok });
}
