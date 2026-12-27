import { expect, it } from "vitest";
import { fixWording, repairSavedPageContent } from "./fix-saved-wording";

it("always reads curated publication", () => {
  for (const w of ["currated journal", "curated journal", "private-view journal", "private-view publication", "currated publication"])
    expect(fixWording(`a ${w} for`)).toBe("a curated publication for");
});
it("repairs a saved letter without breaking it", () => {
  localStorage.setItem("magorium_page_content", JSON.stringify({ editorsLetter: { body1: "Welcome — a currated journal for" }, contributors: { images: ["x"] } }));
  repairSavedPageContent();
  expect(JSON.parse(localStorage.getItem("magorium_page_content")!)).toEqual({ editorsLetter: { body1: "Welcome — a curated publication for" }, contributors: { images: ["x"] } });
});
