// The tailored CV (ARCHITECTURE §7, step 3), from the CV as the profile holds it now and the kept
// changes of a tailoring turn: its card, each change on its line, and its printed form. A change
// that no longer fits the CV shows nowhere. Claude chose these while the owner was away (Q. 13).
import type { StoredCv } from "@applycalm/core/cvs";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import { tailorableOf } from "@applycalm/core/tailor";
import {
  applyPatches,
  checkPatches,
  type Patch,
  type TailorableCv,
} from "@applycalm/resume-engine/patches";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import type { TailoredCv } from "../shared/job.ts";
import { type CvWords, printableCv } from "./cv-printable.ts";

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
  return { tailorable: tailorableOf(source.cv.summary, shown), citable: new Set(citable) };
}

/** The CV of `source` with `tailored`'s summary, skills and bullets, as it prints. */
function printedAs(source: CvSource, tailored: TailorableCv): PrintableCv {
  const entries = source.entries.map((entry) => {
    const changed = tailored.entries.find((found) => found.id === entry.id);
    return changed === undefined ? entry : { ...entry, bullets: changed.bullets };
  });
  const cv = { ...source.cv, summary: tailored.summary };
  return { ...printableCv(cv, source.profile, entries, source.words), skills: tailored.skills };
}

/** The changes of `patches` that fit the CV as it is now, each with its place in the list. */
function fitting(source: CvSource, patches: readonly Patch[]) {
  const { tailorable, citable } = tailoringOf(source);
  return { tailorable, accepted: checkPatches(tailorable, citable, patches).accepted };
}

/** The card's places, in its order: the summary, the skills, then each entry's lines. */
function placesOf(cv: PrintableCv, summary: string) {
  const entries = cv.sections.flatMap((section) =>
    section.entries.map((entry) => ({
      heading: [entry.org, entry.title, entry.dates].filter((part) => part !== "").join(" · "),
      texts: entry.bullets,
    })),
  );
  return [
    { heading: summary, texts: [cv.summary] },
    { heading: cv.skillsHeading, texts: [cv.skills.join(" · ")] },
    ...entries,
  ];
}

const nameOf = (entry: StoredEntry) =>
  entry.org === "" ? entry.title : `${entry.org} · ${entry.title}`;

/** The card of the CV `source` holds, with each change of `patches` that fits it on its line. */
export function tailoredCard(source: CvSource, patches: readonly Patch[]): TailoredCv {
  const { tailorable, accepted } = fitting(source, patches);
  const before = printedAs(source, tailorable);
  const places = placesOf(before, source.words.summary);
  // Two changes never write one place (checkPatches), so each line shows at most one.
  const changes = accepted.map(({ index, patch }) => ({
    index,
    sources: patch.cites.flatMap((id) =>
      source.entries.filter((entry) => entry.id === id).map(nameOf),
    ),
    places: placesOf(printedAs(source, applyPatches(tailorable, [patch])), source.words.summary),
  }));
  const lineOf = (place: number, line: number, was: string) => {
    const change = changes.find((found) => found.places[place]?.texts[line] !== was);
    if (change === undefined) return was === "" ? [] : [{ text: was }];
    const text = change.places[place]?.texts[line] ?? "";
    const marked = { index: change.index, sources: change.sources };
    return [was === "" ? { text, change: marked } : { text, was, change: marked }];
  };
  const sections = places.map(({ heading, texts }, place) => ({
    heading,
    lines: texts.flatMap((was, line) => lineOf(place, line, was)),
  }));
  return {
    language: before.language,
    name: before.name,
    headline: before.title,
    sections: sections.filter((section) => section.lines.length > 0),
  };
}

/**
 * The CV of `source` as it prints with the changes of `patches` the person kept, by their places.
 * A kept change that no longer fits the CV fails, so the person sees the card again.
 */
export function tailoredPrint(
  source: CvSource,
  patches: readonly Patch[],
  kept: readonly number[],
): PrintableCv {
  const { tailorable, accepted } = fitting(source, patches);
  const gone = kept.find((index) => !accepted.some((found) => found.index === index));
  if (gone !== undefined) throw new Error(`The tailoring's change ${gone} no longer fits the CV.`);
  const keeping = accepted.filter((found) => kept.includes(found.index));
  return printedAs(
    source,
    applyPatches(
      tailorable,
      keeping.map((found) => found.patch),
    ),
  );
}
