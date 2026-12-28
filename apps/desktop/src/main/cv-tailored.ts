// The tailored CV (ARCHITECTURE §7, step 3), from the CV as the profile holds it now and the kept
// changes of a tailoring turn: its card, each change on its line, and its printed form. A change
// that no longer fits the CV, or whose line no longer has its words, shows nowhere (the owner,
// 2026-12-08).
import type { StoredCv } from "@applycalm/core/cvs";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import { tailorableOf } from "@applycalm/core/tailor";
import {
  type Accepted,
  applyPatches,
  type BoundPatch,
  type ChangedLine,
  changedLines,
  fitting as stillFitting,
  type TailorableCv,
} from "@applycalm/resume-engine/patches";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import type { TailoredCv } from "../shared/tailored-cv.ts";
import { type CvWords, nameLine, printableCv } from "./cv-printable.ts";

/** A CV of the person's, with the profile it is built on and its language's words. */
export interface CvSource {
  readonly cv: StoredCv;
  readonly profile: StoredProfile | undefined;
  readonly entries: readonly StoredEntry[];
  readonly words: CvWords;
}

/** The CV as tailoring changes it, and the entries a change may cite (PROGRESS, Questions 6). */
function tailoringOf(source: CvSource) {
  const shown = source.cv.entryIds.flatMap((id) =>
    source.entries.filter((entry) => entry.id === id),
  );
  const citable = source.entries.filter((entry) => entry.useInCvs).map((entry) => entry.id);
  return { tailorable: tailorableOf(source.cv, shown), citable: new Set(citable) };
}

/** The changes of `patches` that fit the CV as it is now, each with its place in the list. */
function fitting(source: CvSource, patches: readonly BoundPatch[]) {
  const { tailorable, citable } = tailoringOf(source);
  return { tailorable, accepted: stillFitting(tailorable, citable, patches) };
}

/**
 * The CV of `source` as it prints, with each shown entry's lines under `changes`. The print puts a
 * job's lines and its projects' under one heading, so each line prints as a key, and `lineOf`
 * leads from a key back to its line. A project that had no line prints its name, whatever the
 * changes add, so no change adds or removes a name. The name prints as a key too, so no text of
 * the profile is ever read as one.
 */
function laidOut(source: CvSource, tailorable: TailorableCv, changes: readonly Accepted[]) {
  const lines = new Map<string, ChangedLine>();
  const entries = source.entries.map((entry) => {
    const shown = tailorable.entries.find((found) => found.id === entry.id);
    if (shown === undefined) return entry;
    const name = nameLine(entry, source.entries).map((text): ChangedLine => ({ text }));
    const keys = [...name, ...changedLines(shown, changes)].map((line) => {
      const key = `\u0000${lines.size}`;
      lines.set(key, line);
      return key;
    });
    return { ...entry, bullets: keys };
  });
  const printed = printableCv(source.cv, source.profile, entries, source.words);
  const lineOf = (key: string): ChangedLine => {
    const line = lines.get(key);
    if (line === undefined) throw new Error("The printed CV holds a line that was not laid out.");
    return line;
  };
  return { printed, lineOf };
}

const SEPARATOR = " · ";

/** The summary's line and the skills' line under `changes`, which hold one change of each at most. */
function headOf(cv: TailorableCv, changes: readonly Accepted[]) {
  let summary: ChangedLine = { text: cv.summary };
  let skills: ChangedLine = { text: cv.skills.join(SEPARATOR) };
  for (const { index, patch } of changes) {
    if (patch.kind === "replace_summary") {
      const { text } = patch;
      summary =
        cv.summary === ""
          ? { text, change: { index, patch, kind: "added" } }
          : { text, was: cv.summary, change: { index, patch, kind: "rewritten" } };
    } else if (patch.kind === "reorder_skills") {
      const text = patch.skills.join(SEPARATOR);
      skills = { text, was: skills.text, change: { index, patch, kind: "rewritten" } };
    }
  }
  return { summary, skills };
}

const nameOf = (entry: StoredEntry) =>
  entry.org === "" ? entry.title : `${entry.org} · ${entry.title}`;

type CardLine = TailoredCv["sections"][number]["lines"][number];

/** A line as the card shows it. A change that leaves its line as it was shows as no change. */
function cardLine(source: CvSource, line: ChangedLine): CardLine {
  const { text, was, change } = line;
  if (change === undefined || text === was) return { text };
  const sources = change.patch.cites.flatMap((id) =>
    source.entries.filter((entry) => entry.id === id).map(nameOf),
  );
  const marked = { index: change.index, kind: change.kind, sources };
  return was === undefined ? { text, change: marked } : { text, was, change: marked };
}

/** The card of the CV `source` holds, with each change of `patches` that fits it on its line. */
export function tailoredCard(source: CvSource, patches: readonly BoundPatch[]): TailoredCv {
  const { tailorable, accepted } = fitting(source, patches);
  const { printed, lineOf } = laidOut(source, tailorable, accepted);
  const { summary, skills } = headOf(tailorable, accepted);
  const entries = printed.sections.flatMap((section) =>
    section.entries.map((entry) => ({
      heading: [entry.org, entry.title, entry.dates].filter((part) => part !== "").join(SEPARATOR),
      lines: entry.bullets.map(lineOf),
    })),
  );
  const places = [
    { heading: source.words.summary, lines: [summary] },
    { heading: printed.skillsHeading, lines: [skills] },
    ...entries,
  ];
  const sections = places.map(({ heading, lines }) => ({
    heading,
    lines: lines
      .map((line) => cardLine(source, line))
      .filter((line) => line.change !== undefined || line.text !== ""),
  }));
  return {
    language: printed.language,
    name: printed.name,
    headline: printed.title,
    sections: sections.filter((section) => section.lines.length > 0),
  };
}

/**
 * The CV of `source` as it prints with the changes of `patches` the person kept, by their places.
 * A kept change that no longer fits the CV fails, so the person sees the card again.
 */
export function tailoredPrint(
  source: CvSource,
  patches: readonly BoundPatch[],
  kept: readonly number[],
): PrintableCv {
  const { tailorable, accepted } = fitting(source, patches);
  const gone = kept.find((index) => !accepted.some((found) => found.index === index));
  if (gone !== undefined) throw new Error(`The tailoring's change ${gone} no longer fits the CV.`);
  const keeping = accepted.filter((found) => kept.includes(found.index));
  const { printed, lineOf } = laidOut(source, tailorable, keeping);
  const { summary, skills } = applyPatches(
    tailorable,
    keeping.map((found) => found.patch),
  );
  // A removed line prints nothing, and neither does a project whose every line was removed.
  const left = (key: string): string[] => {
    const line = lineOf(key);
    return line.change?.kind === "removed" ? [] : [line.text];
  };
  const sections = printed.sections.map((section) => ({
    ...section,
    entries: section.entries.map((entry) => ({ ...entry, bullets: entry.bullets.flatMap(left) })),
  }));
  return { ...printed, summary, skills, sections };
}
