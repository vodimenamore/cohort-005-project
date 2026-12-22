import { MAX_NOTE_LENGTH } from "~/lib/notes";

export type NoteDraftStatus = {
  length: number;
  maxLength: number;
  tooLong: boolean;
  empty: boolean;
  unsaved: boolean;
  canSave: boolean;
};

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
  const trimmed = draft.trim();
  const tooLong = trimmed.length > MAX_NOTE_LENGTH;
  const empty = trimmed.length === 0;
  // saveNote stores the trimmed body, so whitespace around the draft is not an edit.
  const unsaved = trimmed !== (savedBody ?? "");

  return {
    length: trimmed.length,
    maxLength: MAX_NOTE_LENGTH,
    tooLong,
    empty,
    unsaved,
    canSave: unsaved && !empty && !tooLong,
  };
}
