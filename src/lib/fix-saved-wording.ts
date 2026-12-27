// The Magorium is "a curated publication", never a "journal". Older wording can
// still sit in a browser that once edited the pages in the admin, and it would
// override the corrected text there. This repairs that saved copy on load.
const STORAGE_KEY = "magorium_page_content";

export function fixWording(text: string): string {
  return text
    .replace(/\b(currated|curated|private-view)\s+(journal|publication)\b/gi, "curated publication")
    .replace(/\bcurrated\b/g, "curated")
    .replace(/\bCurrated\b/g, "Curated");
}

export function repairSavedPageContent(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const fixed = fixWording(raw);
    if (fixed !== raw) localStorage.setItem(STORAGE_KEY, fixed);
  } catch { /* storage unavailable */ }
}
