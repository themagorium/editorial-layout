import HolidayLetterPage from "./HolidayLetterPage";
import FoundingLetterPage from "./FoundingLetterPage";

/** Which letter shows at /editors-letter. Set to "founding" to bring the original back. */
const CURRENT_LETTER: "holiday" | "founding" = "holiday";

export default function EditorsLetterPage() {
  return CURRENT_LETTER === "holiday" ? <HolidayLetterPage /> : <FoundingLetterPage />;
}
