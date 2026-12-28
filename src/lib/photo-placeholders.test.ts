import { expect, it } from "vitest";
import { isPhotoPlaceholder, stripPhotoPlaceholders } from "../../api/lib/photo-placeholders";

it("removes working notes and keeps the photo, credit and real captions", () => {
  const story = { id: "h", title: "CHI Geneva", body: [
    { id: "0", type: "image", content: "data:x", caption: "Opening photo — upload image", citation: "Photo courtesy of Millie Sealana / The Magorium" },
    { id: "1", type: "image", content: "data:y", caption: "Upload photo", title: "Steve Guerdat" },
    { id: "2", type: "image", content: "data:z", caption: "Opening photo of the arena at Palexpo" },
    { id: "3", type: "text", content: "Upload photo" },
  ] };
  const out = stripPhotoPlaceholders(story);
  expect(out.body.map((b) => b.caption)).toEqual(["", "", "Opening photo of the arena at Palexpo", undefined]);
  expect(out.body[0]).toMatchObject({ content: "data:x", citation: "Photo courtesy of Millie Sealana / The Magorium" });
  expect(out.body[3].content).toBe("Upload photo");
  expect(story.body[0].caption).toBe("Opening photo — upload image");
  expect(stripPhotoPlaceholders(null)).toBeNull();
});
it("recognises every default", () => {
  for (const c of ["Upload photo or video", "Upload video", "Featured image", "Featured video", "Upload photo — describe what's shown"]) expect(isPhotoPlaceholder(c)).toBe(true);
});
