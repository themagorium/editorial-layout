// Default captions the admin once put on empty photo slots. They are working
// notes, not captions, so they are removed whenever a story is read or saved.
const PLACEHOLDER = /^(opening photo\s*[—–-]\s*upload image|upload (photo|image|video)( or video)?(\s*[—–-].*)?|featured (image|video))$/i;

export function isPhotoPlaceholder(value: unknown): boolean {
  return typeof value === "string" && PLACEHOLDER.test(value.trim());
}

export function stripPhotoPlaceholders<T>(story: T): T {
  const body = (story as { body?: unknown } | null | undefined)?.body;
  if (!Array.isArray(body)) return story;
  return { ...story, body: body.map((b) => (b && isPhotoPlaceholder(b.caption) ? { ...b, caption: "" } : b)) };
}
