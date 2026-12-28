import type { CvUse, Entry } from "../../shared/profile.ts";
import type { EntryInput } from "@applycalm/core/profile-inputs";
import { type EntryPlace, readEntry, skillsText } from "@applycalm/core/profile-forms";

/**
 * The CVs that stop showing the entry when the form's save keeps it out of CVs. None when it
 * stays in CVs, is new, or no CV shows it.
 */
export function cvsLosing(input: EntryInput, cvs: readonly CvUse[]): readonly CvUse[] {
  const { entryId } = input;
  if (input.useInCvs || entryId === null) return [];
  return cvs.filter((cv) => cv.rows.includes(entryId));
}

/**
 * The save the `keep-out` address asks about: the entry as its untouched form sends it with the
 * box unticked. Nothing when no CV shows the entry, so the address then opens the plain form.
 */
export function askedAbout(
  place: EntryPlace,
  entry: Entry | undefined,
  cvs: readonly CvUse[],
): EntryInput | undefined {
  if (entry === undefined) return undefined;
  // A text area gives its line breaks as "\n", whatever the entry holds.
  const text = entry.text.replaceAll(/\r\n?/g, "\n");
  const shown = new Map([
    ["name", entry.name],
    ["text", text],
    ["skills", skillsText(entry.skills)],
  ]);
  const read = readEntry((name) => shown.get(name) ?? "", place, entry.skills);
  if (!("input" in read) || cvsLosing(read.input, cvs).length === 0) return undefined;
  return read.input;
}
