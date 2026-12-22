import { describe, it, expect } from "vitest";
import { noteDraftStatus } from "../index";
import { MAX_NOTE_LENGTH } from "~/lib/notes";

describe("noteDraftStatus", () => {
  it("cannot save an empty box when there is no Note yet", () => {
    expect(noteDraftStatus("", null)).toEqual({
      length: 0,
      maxLength: MAX_NOTE_LENGTH,
      tooLong: false,
      empty: true,
      unsaved: false,
      canSave: false,
    });
  });

  it("treats whitespace alone as empty", () => {
    const status = noteDraftStatus("   \n ", null);
    expect(status.empty).toBe(true);
    expect(status.canSave).toBe(false);
  });

  it("can save a first Note", () => {
    const status = noteDraftStatus("Generics are like parameters", null);
    expect(status.unsaved).toBe(true);
    expect(status.canSave).toBe(true);
    expect(status.length).toBe(28);
  });

  it("has nothing to save when the box matches the saved Note", () => {
    const status = noteDraftStatus("Same words", "Same words");
    expect(status.unsaved).toBe(false);
    expect(status.canSave).toBe(false);
  });

  it("ignores surrounding whitespace when comparing to the saved Note", () => {
    expect(noteDraftStatus("  Same words\n", "Same words").unsaved).toBe(false);
  });

  it("can save an edit to the saved Note", () => {
    const status = noteDraftStatus("New words", "Old words");
    expect(status.unsaved).toBe(true);
    expect(status.canSave).toBe(true);
  });

  it("counts the trimmed length", () => {
    expect(noteDraftStatus("  abc  ", null).length).toBe(3);
  });

  it("allows a Note of exactly the limit", () => {
    const status = noteDraftStatus("a".repeat(MAX_NOTE_LENGTH), null);
    expect(status.tooLong).toBe(false);
    expect(status.canSave).toBe(true);
  });

  it("refuses a Note one character over the limit", () => {
    const status = noteDraftStatus("a".repeat(MAX_NOTE_LENGTH + 1), null);
    expect(status.tooLong).toBe(true);
    expect(status.canSave).toBe(false);
  });

  it("marks clearing a saved Note as unsaved but not saveable", () => {
    const status = noteDraftStatus("", "Old words");
    expect(status.unsaved).toBe(true);
    expect(status.empty).toBe(true);
    expect(status.canSave).toBe(false);
  });
});
