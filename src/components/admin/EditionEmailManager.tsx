import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Send, Eye, RotateCcw } from "lucide-react";
import { getAdminPublishToken } from "@/lib/admin-auth";
import { formatEditionLabel } from "@/lib/content-store";
import type { HeroItem, Article } from "@/lib/content-store";
import { LETTER_VERSION, editionHtml, type EditionLetter, type EditionStory } from "../../../api/lib/edition-email";
import { buildLetter, clearDraft, loadDraft, saveDraft } from "@/lib/edition-letter";

// Admin tab: write, preview and send the "latest edition" email to subscribers.
// The letter is filled in from the chosen edition's stories and can be edited
// before sending. Sending is recorded per edition on the server, so nobody
// receives the same edition twice.

const SITE = "https://www.themagorium.com";

type Status = { activeSubscribers: number; alreadySent: number; stillToSend: number };

async function call(body: Record<string, unknown>) {
  const response = await fetch("/api/subscribe", {
    method: "POST",
    headers: { Authorization: `Bearer ${getAdminPublishToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, letterVersion: LETTER_VERSION }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) throw new Error(payload.error || `Request failed (${response.status}). Sign out and back in.`);
  return payload;
}

const input = "w-full bg-secondary text-foreground px-3 py-2 rounded text-sm border border-border focus:outline-none focus:border-primary";
const label = "block text-xs font-sans uppercase tracking-wider text-muted-foreground mb-1";

export default function EditionEmailManager({ heroes, articles, liveEditions }: {
  heroes: HeroItem[];
  articles: Article[];
  /** Editions readers can see on the site now. */
  liveEditions: string[];
}) {
  const [picked, setPicked] = useState("");
  const latestLive = useMemo(() => [...liveEditions].sort().reverse()[0] || "", [liveEditions]);
  // Opens on the latest live edition, whatever is being worked on elsewhere in the admin.
  const edition = picked || latestLive;

  const fresh = useCallback(() => buildLetter(edition, heroes, articles, liveEditions, edition === latestLive), [edition, heroes, articles, liveEditions, latestLive]);
  // A saved draft with no opening line falls back to the prepared letter.
  const startingLetter = () => { const d = loadDraft(edition); return d?.intro?.trim() ? d : fresh(); };
  const [letter, setLetterState] = useState<EditionLetter>(() => startingLetter());
  // Only letters Millie has edited are saved in the browser; an untouched one is
  // always rebuilt, so it can never go out of date.
  const edited = useRef(false);
  const setLetter = (v: EditionLetter | ((l: EditionLetter) => EditionLetter)) => { edited.current = true; setLetterState(v); };
  const [status, setStatus] = useState<Status | null>(null);
  const [previewTo, setPreviewTo] = useState("msealana@gmail.com, millie@themagorium.com");
  const [busy, setBusy] = useState<"" | "preview" | "send">("");
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState("");

  useEffect(() => { edited.current = false; setLetterState(startingLetter()); setConfirming(false); }, [edition]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (edition && edited.current) saveDraft(edition, letter); }, [edition, letter]);

  // An untouched letter follows the edition's stories as they load or change.
  useEffect(() => { if (edition && !edited.current && !loadDraft(edition)) setLetterState(fresh()); }, [edition, fresh]);

  const refreshStatus = useCallback(async () => {
    if (!edition) return;
    try { setStatus(await call({ action: "edition-status", editionId: edition })); } catch (e) { setStatus(null); toast.error((e as Error).message); }
  }, [edition]);
  useEffect(() => { void refreshStatus(); }, [refreshStatus]);

  const set = <K extends keyof EditionLetter>(k: K, v: EditionLetter[K]) => setLetter((l) => ({ ...l, [k]: v }));
  const setStory = (list: "features" | "picks", i: number, k: keyof EditionStory, v: string) =>
    setLetter((l) => ({ ...l, [list]: l[list].map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));

  const problems = [
    !letter.intro.trim() && "Write the opening line.",
    letter.features.some((f) => !f.title.trim() || !f.blurb.trim()) && "Every feature needs a title and a line.",
  ].filter(Boolean) as string[];

  const sendPreview = async () => {
    const to = previewTo.split(/[\s,;]+/).filter(Boolean);
    setBusy("preview");
    try {
      const r = await call({ action: "edition-preview", letter, to });
      const failed = (r.preview || []).filter((x: { ok: boolean }) => !x.ok);
      if (failed.length) toast.error(`Preview failed for ${failed.map((x: { email: string }) => x.email).join(", ")}`);
      else toast.success(`Preview sent to ${to.join(", ")}`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };

  const sendAll = async () => {
    setBusy("send");
    try {
      let total = 0;
      // Each call sends for up to ~40 seconds; keep going until nobody is left.
      for (let round = 0; round < 1000; round++) {
        const r = await call({ action: "edition-send", editionId: edition, confirm: "SEND", letter });
        total += r.sent || 0;
        if (r.copyError) toast.error("Subscribers were emailed, but your copy to millie@themagorium.com failed.");
        setProgress(r.remaining ? `Sent ${total.toLocaleString()} · ${Number(r.remaining).toLocaleString()} to go…` : "");
        if (!r.remaining || !r.sent) break;
      }
      toast.success(total ? `${formatEditionLabel(edition)} sent to ${total} subscriber${total === 1 ? "" : "s"}.` : "Everyone already has this edition.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); setConfirming(false); setProgress(""); void refreshStatus(); }
  };

  const html = useMemo(() => editionHtml(letter, `${SITE}/`), [letter]);

  if (!edition) return <p className="text-sm text-muted-foreground">Loading the live editions…</p>;

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-foreground">Edition email: {formatEditionLabel(edition)}</h3>
            <p className="text-sm text-muted-foreground font-sans">Opens on your latest live edition. The letter fills in from its stories; edit anything before sending.</p>
            <label className={`${label} mt-3`} htmlFor="email-edition">Edition to email</label>
            <select id="email-edition" className={input} value={edition} onChange={(e) => setPicked(e.target.value)}>
              {[...liveEditions].sort().reverse().map((e) => <option key={e} value={e}>{formatEditionLabel(e)}</option>)}
            </select>
          </div>
          <button type="button" onClick={() => { edited.current = false; clearDraft(edition); setLetterState(fresh()); }} className="flex items-center gap-2 px-3 py-2 text-xs border border-border rounded text-muted-foreground hover:text-foreground"><RotateCcw className="w-3.5 h-3.5" />Refill from edition</button>
        </div>

        {status && (
          <div className="text-sm font-sans bg-card border border-border rounded p-3">
            {status.alreadySent > 0
              ? <span className="text-emerald-400">✓ Sent to {status.alreadySent} of {status.activeSubscribers} subscribers.</span>
              : <span>Not sent yet.</span>}{" "}
            <span className="text-muted-foreground">{status.stillToSend} still to receive it. A copy always goes to millie@themagorium.com.</span>
          </div>
        )}

        <div><label className={label}>Subject</label><input className={input} value={letter.subject} onChange={(e) => set("subject", e.target.value)} /></div>
        <div><label className={label}>Inbox preview line</label><input className={input} value={letter.preview} onChange={(e) => set("preview", e.target.value)} /></div>
        <div><label className={label}>Heading</label><input className={input} value={letter.heading} onChange={(e) => set("heading", e.target.value)} /></div>
        <div><label className={label}>Opening line</label><textarea className={input} rows={3} placeholder="e.g. As the year draws to a close, this edition travels from…" value={letter.intro} onChange={(e) => set("intro", e.target.value)} /></div>
        <div><label className={label}>Closing greeting (centered above your signature, optional)</label><input className={input} value={letter.closing || ""} onChange={(e) => set("closing", e.target.value)} /></div>
        <div>
          <label className={label}>Sign-off</label><input className={input} placeholder="With warm regards," value={letter.signoff || ""} onChange={(e) => set("signoff", e.target.value)} />
          <label className="mt-2 flex items-center gap-2 text-sm text-muted-foreground font-sans"><input type="checkbox" checked={letter.goldSignature === true} onChange={(e) => set("goldSignature", e.target.checked)} />Gold signature (footer in indigo)</label>
        </div>

        <div className="space-y-3">
          <p className={label}>Feature stories</p>
          {letter.features.map((f, i) => (
            <div key={`f${i}`} className="space-y-2 border border-border rounded p-3">
              <input className={input} value={f.title} onChange={(e) => setStory("features", i, "title", e.target.value)} placeholder="Title" />
              <textarea className={input} rows={2} value={f.blurb} onChange={(e) => setStory("features", i, "blurb", e.target.value)} placeholder="One sentence" />
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <p className={label}>Editor's Picks</p>
          {letter.picks.map((p, i) => (
            <div key={`p${i}`} className="grid gap-2 sm:grid-cols-[2fr_3fr]">
              <input className={input} value={p.title} onChange={(e) => setStory("picks", i, "title", e.target.value)} placeholder="Title" />
              <input className={input} value={p.blurb} onChange={(e) => setStory("picks", i, "blurb", e.target.value)} placeholder="Short line" />
            </div>
          ))}
        </div>

        <div className="space-y-2 border border-border rounded p-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(letter.missed)} onChange={(e) => set("missed", e.target.checked ? (fresh().missed || null) : null)} /> “In case you missed it”: link to the previous edition</label>
          {letter.missed && (
            <>
              <input className={input} value={letter.missed.label} onChange={(e) => set("missed", { ...letter.missed!, label: e.target.value })} />
              <input className={input} value={letter.missed.text} onChange={(e) => set("missed", { ...letter.missed!, text: e.target.value })} placeholder="Its lead stories" />
            </>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(letter.archiveUrl)} onChange={(e) => set("archiveUrl", e.target.checked ? `${SITE}/archive` : null)} /> “Browse the archive” link</label>
        </div>

        <div className="space-y-2 border border-border rounded p-3">
          <label className={label}>Send a preview to</label>
          <input className={input} value={previewTo} onChange={(e) => setPreviewTo(e.target.value)} />
          <button type="button" onClick={() => void sendPreview()} disabled={busy !== "" || problems.some((p) => !p.startsWith("This edition"))} className="flex items-center gap-2 px-4 py-2 text-sm border border-primary text-primary rounded hover:bg-primary/10 disabled:opacity-60"><Eye className="w-4 h-4" />{busy === "preview" ? "Sending preview…" : "Send preview"}</button>
        </div>

        {problems.length > 0 && <ul className="text-sm text-yellow-500 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}

        <div className="border border-border rounded p-3">
          {!confirming ? (
            <button type="button" onClick={() => setConfirming(true)} disabled={busy !== "" || problems.length > 0 || !status?.stillToSend} className="flex items-center gap-2 px-5 py-2 text-sm font-medium bg-primary text-primary-foreground rounded hover:opacity-90 disabled:opacity-60">
              <Send className="w-4 h-4" />{status && !status.stillToSend ? "Everyone has this edition" : `Send to ${status?.stillToSend?.toLocaleString() ?? "…"} subscribers`}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Send {formatEditionLabel(edition)} to {status?.stillToSend} subscribers now? This can't be undone.</span>
              <button type="button" onClick={() => void sendAll()} disabled={busy !== ""} className="px-4 py-2 text-sm rounded bg-primary text-primary-foreground disabled:opacity-60">{busy === "send" ? (progress || "Sending…") : "Yes, send"}</button>
              <button type="button" onClick={() => setConfirming(false)} className="px-3 py-2 text-sm rounded border border-border text-muted-foreground">Cancel</button>
            </div>
          )}
        </div>
      </div>

      <div>
        <p className={label}>How it will look</p>
        <iframe title="Edition email preview" srcDoc={html} className="w-full h-[1400px] rounded border border-border bg-white" sandbox="" />
      </div>
    </div>
  );
}
