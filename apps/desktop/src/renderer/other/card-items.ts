// The cards of an application of another computer, as the desktop's own cards take them.
import { isLanguageCode } from "@applycalm/core/languages";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { Picked } from "@applycalm/core/phone-side/fit-choice";
import { type Language, SOURCE_LANGUAGE } from "../../shared/languages.ts";
import { listed } from "../format.ts";
import type { CvLine, FeedItem, Local } from "../preview/model.ts";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { readonly kind: K }>;

/** A question that waits. The other computer says nothing of when the agent asked it. */
export function questionItem(
  asked: PhoneJob["questions"][number],
): Omit<Item<"question">, "at" | "kind"> {
  const { saveable, ...card } = asked;
  return { ...card, saved: false, ...(saveable ? {} : { saveable }) };
}

export const siteItem = ({ asked, ...card }: NonNullable<PhoneJob["site"]>): Item<"site"> => ({
  kind: "site",
  at: new Date(asked),
  ...card,
});

export type Fit = NonNullable<PhoneJob["fit"]>;
export type CvChanges = NonNullable<PhoneJob["cvChanges"]>;

// The agent's words are in the person's language, so both languages show them as written.
const asWritten = (text: string): Local => ({ en: text, ar: text });

/** The fit, with the person's CVs there. One they removed is named and can't be chosen. */
export function fitItem(fit: Fit): Omit<Item<"fit">, "at" | "kind"> {
  const { proposed, removed, language } = fit;
  const cvs = fit.cvs.map(({ title, ...cv }) => ({ ...cv, headline: title }));
  const gone = { id: proposed, language, headline: "", removed: true } as const;
  return {
    cv: proposed,
    cvs: removed === undefined ? cvs : [...cvs, { ...gone, name: removed }],
    language,
    reasons: fit.reasons.map(asWritten),
    strengths: fit.strengths.map(asWritten),
    gaps: fit.gaps.map(asWritten),
    chosen: false,
  };
}

function lineItem(
  { text, was, change }: CvChanges["sections"][number]["lines"][number],
  { off, asked, comments = [] }: CvChanges,
  language: Language,
): CvLine {
  const sent = asked ? comments.find(({ index }) => index === change.index)?.text : undefined;
  return {
    text,
    ...(was === undefined ? {} : { was }),
    change: {
      kind: change.kind ?? (was === undefined ? "added" : "rewritten"),
      index: change.index,
      source: listed(change.sources, language),
      kept: !off.includes(change.index),
      ...(sent === undefined ? {} : { sent }),
    },
  };
}

/**
 * The choice on the fit card. A CV the person picked stays it once it is removed there, so that the
 * proposed one does not go in its place unseen.
 */
export const choiceIn = (fit: Fit, { cv, language }: Picked) => ({
  cv: cv ?? fit.proposed,
  language: language ?? fit.language,
});

/** The lines of a CV that change, in the app's `language`. Nothing else of the CV comes here. */
export function cvItem(changes: CvChanges, language: Language): Omit<Item<"cv">, "at" | "kind"> {
  const { sections, original } = changes;
  return {
    // An import can keep a language's own words, which are no code.
    language: isLanguageCode(changes.language) ? changes.language : SOURCE_LANGUAGE,
    sections: sections.map(({ heading, lines }) => ({
      heading,
      lines: lines.map((line) => lineItem(line, changes, language)),
    })),
    ...(original === undefined ? {} : { original }),
  };
}
