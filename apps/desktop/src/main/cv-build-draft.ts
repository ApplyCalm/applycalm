// The CV the person builds with the agent, as it is kept over a restart, and each move from one step
// to the next (ARCHITECTURE §7, step 1). Nothing here runs an agent or writes to the profile.
import { Schema } from "effect";
import {
  BuildAskSchema,
  type BuildAsk,
  type BuildFor,
  BuildForSchema,
  type BuildStart,
  BuildStartSchema,
  type BuildStep,
  PARTS_MAX,
} from "../shared/cv-build.ts";
import type { GivenText } from "./cv-given.ts";
import type { OwnPageRead } from "./cv-own-page.ts";

const PartSchema = Schema.Struct({
  id: Schema.String,
  address: Schema.String,
  title: Schema.String,
  text: Schema.String,
  cut: Schema.Boolean,
  /** Whether it went to an agent once, as it is or as it was read before. */
  sent: Schema.Boolean,
});

export const BuildDraftSchema = Schema.Struct({
  start: BuildStartSchema,
  from: BuildForSchema,
  parts: Schema.Array(PartSchema),
  /** The CV, once it is saved. */
  cv: Schema.NullOr(Schema.Int),
  asks: Schema.Array(BuildAskSchema),
  /** The question on show, or as many as there are once all were reached. */
  at: Schema.Int,
  /** How many things the saves left out, as no text says them. */
  leftOut: Schema.Int,
});
export type BuildDraft = typeof BuildDraftSchema.Type;

/** What ApplyCalm asks a person with nothing to start from, before any agent works. */
const OPENING: readonly BuildAsk[] = [
  { about: "contact" },
  { about: "work" },
  { about: "study" },
  { about: "skills" },
];

export const newDraft = (start: BuildStart, from: BuildFor): BuildDraft => ({
  start,
  from,
  parts: [],
  cv: null,
  asks: start === "nothing" ? OPENING : [],
  at: 0,
  leftOut: 0,
});

/** `draft` with the part read, which takes the place of the same page read before. */
export function withPart(draft: BuildDraft, page: OwnPageRead): BuildDraft | undefined {
  if (isFull(draft, page.address)) return undefined;
  const others = draft.parts.filter(({ address }) => address !== page.address);
  const id = String(1 + Math.max(0, ...draft.parts.map((part) => Number(part.id))));
  const sent = draft.parts.some((part) => part.address === page.address && part.sent);
  return { ...draft, parts: [...others, { id, sent, ...page }] };
}

/** Whether `draft` has no place for the page at `address`. One it has takes its own place. */
export const isFull = ({ parts }: BuildDraft, address: string): boolean =>
  parts.length >= PARTS_MAX && !parts.some((part) => part.address === address);

/** `draft` with every part it holds known as sent. */
export const withSent = (draft: BuildDraft): BuildDraft => ({
  ...draft,
  parts: draft.parts.map((part) => ({ ...part, sent: true })),
});

export const withoutPart = (draft: BuildDraft, id: string): BuildDraft => ({
  ...draft,
  parts: draft.parts.filter((part) => part.id !== id),
});

const answered = ({ answer }: BuildAsk): boolean => typeof answer === "string";

/** `draft` with the answer to the question at `at`, on to the next, or as it was for no such one. */
export function withAnswer(draft: BuildDraft, at: number, answer: string | null): BuildDraft {
  if (at >= draft.asks.length || at > draft.at) return draft;
  const asks = draft.asks.map((ask, place) => (place === at ? { ...ask, answer } : ask));
  // An answer changed from the list of all of them leads back to that list.
  const next = asks.findIndex((ask, place) => place > at && ask.answer === undefined);
  return { ...draft, asks, at: next < 0 ? asks.length : next };
}

/** Whether the person reached every question and skipped each. */
export const skippedAll = ({ asks, at }: BuildDraft): boolean =>
  asks.length > 0 && at >= asks.length && !asks.some(answered);

/** The step of `draft` while no agent works and the import holds nothing of it. */
export function stepIn({ start, parts, cv, asks, at }: BuildDraft): BuildStep {
  if (asks.length > 0)
    return at < asks.length ? { kind: "question", at, asks } : { kind: "answers", asks };
  if (cv !== null) return { kind: "offer" };
  // The files are the import's own, so the person may still start from something else.
  if (start === "file") return { kind: "start" };
  const shown = parts.map(({ text: _text, ...part }) => part);
  return { kind: "page", parts: shown };
}

/** Whether `draft` holds anything the person would miss. */
export const holdsWork = ({ parts, cv, asks }: BuildDraft): boolean =>
  parts.length > 0 || cv !== null || asks.some(({ answer }) => answer !== undefined);

/** How the review names the answers, and what each question asks. */
export interface BuildWords {
  readonly answers: string;
  readonly questionOf: (ask: BuildAsk) => string;
}

/** What `draft` gives the import to sort, or nothing while it has nothing. */
export function givenBy(draft: BuildDraft, words: BuildWords): GivenText | undefined {
  if (draft.asks.length > 0) {
    const answers = draft.asks.flatMap((ask) =>
      typeof ask.answer === "string"
        ? [{ question: words.questionOf(ask), answer: ask.answer }]
        : [],
    );
    if (answers.length === 0) return undefined;
    return { kind: "answers", name: words.answers, answers, joins: draft.cv };
  }
  const bySite = Map.groupBy(draft.parts, ({ address }) => new URL(address).host);
  const texts = [...bySite].map(([name, parts]) => ({
    name,
    text: parts.map(({ title, text }) => `${title}\n${text}`).join("\n\n"),
  }));
  const [first] = texts;
  return first && { kind: "page", name: first.name, texts };
}
