import { describeDraft, type NoteDraftStatus } from "./lib/draft";

export type { NoteDraftStatus };

/**
 * What the note editor on the Lesson page shows for the text in the box:
 * the character count against the limit, whether it differs from the saved
 * Note, and whether Save is allowed. `savedBody` is null before the Student
 * has written a Note on the Lesson.
 */
export function noteDraftStatus(
  draft: string,
  savedBody: string | null
): NoteDraftStatus {
  return describeDraft(draft, savedBody);
}
