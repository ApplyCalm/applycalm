// The tailored CV in the live Workspace's feed (ARCHITECTURE §7, step 3): the card of the changes the
// agent proposed, the comments the person sent on them, and whether the agent answered those.
import { isOwnCv, MADE_DOCX, needsWordCopy } from "@applycalm/core/approved-files";
import { isLanguageCode } from "@applycalm/core/languages";
import { keptOff } from "@applycalm/core/page-waits";
import type { FeedEvent, JobView } from "../../shared/job.ts";
import { type Language, SOURCE_LANGUAGE } from "../../shared/languages.ts";
import { namedCvFile } from "../cv-file.ts";
import { listed } from "../format.ts";
import type { CvSection, FeedItem } from "../preview/model.ts";
import type { RunEnd } from "../preview/run-end.ts";
import { CONTINUES } from "./live-end.ts";
import { heldCv } from "./live-fill.ts";
import { forkCvOf } from "./live-forks.ts";

type Approval = Extract<FeedEvent, { kind: "tailorApproved" }>;
type CvItem = Extract<FeedItem, { kind: "cv" }>;

const ON_TAILORING: readonly FeedEvent["kind"][] = ["tailor", "tailorAsked", "tailorApproved"];

/** The events since the CV card was last shown, as another CV starts the changes over. */
function sinceCard(view: JobView): readonly FeedEvent[] {
  const events = view.runs.flatMap((run) => run.events);
  return events.slice(events.findLastIndex(({ kind }) => kind === "fit") + 1);
}

/** What came last of the changes proposed, the person's comments on them and their approval. */
export const lastOnTailoring = (view: JobView) =>
  sinceCard(view).findLast((event) => ON_TAILORING.includes(event.kind));

/** Whether the agent works on the person's comments, or is about to. */
export const revising = (view: JobView) =>
  (view.working || view.goingOn) && lastOnTailoring(view)?.kind === "tailorAsked";

/** Whether the application stands at its approved CV until the person says that it may go on. */
export function goAheadWaits(view: JobView): boolean {
  const notice = view.family?.notice;
  if (notice === undefined || view.working) return false;
  return notice.form || lastOnTailoring(view)?.kind === "tailorApproved";
}

/** The places of the changes the app keeps as off (core's page-waits.ts). */
export function turnedOff(view: JobView | undefined): readonly number[] | undefined {
  return keptOff(view && lastOnTailoring(view));
}

type Card = NonNullable<JobView["tailored"]>;

/** The tailored CV's card, each change kept until the person drops it on the card. */
export function cvCard(at: Date, card: Card, language: Language): CvItem {
  const sections: CvSection[] = card.sections.map(({ heading, lines }) => ({
    heading,
    lines: lines.map(({ text, was, change }) => ({
      text,
      ...(was === undefined ? {} : { was }),
      ...(change === undefined
        ? {}
        : {
            change: {
              kind: change.kind ?? (was === undefined ? "added" : "rewritten"),
              index: change.index,
              source: listed(change.sources, language),
              kept: true,
            },
          }),
    })),
  }));
  const { name, headline, original } = card;
  return {
    kind: "cv",
    at,
    language: isLanguageCode(card.language) ? card.language : SOURCE_LANGUAGE,
    name,
    headline,
    sections,
    ...(original === undefined ? {} : { original }),
  };
}

type CvLines = CvSection["lines"];

/** The lines with each change marked kept when the person kept it, by its place, or dropped. */
export const keptIn = (lines: CvLines, kept: readonly number[]): CvLines =>
  lines.map((line) =>
    line.change === undefined
      ? line
      : { ...line, change: { ...line.change, kept: kept.includes(line.change.index ?? -1) } },
  );

/**
 * The file a form gets first of the approved one (`toAttach`). A pack or an email names the PDF.
 */
function goesFirst(approval: Approval, language: string, events: readonly FeedEvent[]) {
  const since = events.slice(events.lastIndexOf(approval));
  const byHand = since.some(({ kind }) => kind === "pack" || kind === "emailDraft");
  const word = !isOwnCv(approval.file) && !byHand && needsWordCopy(language);
  return namedCvFile(word ? MADE_DOCX : approval.file);
}

/**
 * The person's approval settles the card that waits: each change kept or dropped, at its time, and
 * the file this employer gets, which is another of the CV's once the form took that one.
 */
export function approvedCv(
  items: readonly FeedItem[],
  approval: Approval,
  events: readonly FeedEvent[],
): FeedItem[] {
  const { file } = heldCv(events);
  return items.map((item) =>
    item.kind === "cv" && item.approvedAt === undefined
      ? {
          ...item,
          approvedAt: new Date(approval.at),
          file: file ?? goesFirst(approval, item.language, events),
          sections: item.sections.map((section) => ({
            ...section,
            lines: keptIn(section.lines, approval.kept),
          })),
        }
      : item,
  );
}

/** Why the tailored CV has no card: its saved copy is gone, or it holds an excluded entry. */
function noCardWhy(view: JobView, workOn: boolean): RunEnd {
  if (lastOnTailoring(view)?.kind === "tailorApproved") return "savedCvGone";
  return workOn ? "excludedCvCard" : "excludedCvLeftWork";
}

interface Shown {
  readonly view: JobView;
  readonly language: Language;
  /** The application is at work and its posting open. */
  readonly workOn: boolean;
  /** The name of a job not read yet. */
  readonly untitled: string;
}

/** The card of the changes `event` kept. Later ones took the place of those the person commented on. */
export function tailoredNotes(event: FeedEvent, shown: Shown): FeedItem[] {
  const { view, language, workOn, untitled } = shown;
  const at = new Date(event.at);
  const latest = sinceCard(view).findLast(({ kind }) => kind === "tailor");
  if (event !== latest) return [];
  if (view.tailored === null) return [{ kind: "ended", at, reason: noCardWhy(view, workOn) }];
  const card = { ...cvCard(at, view.tailored, language), ...forkCvOf(view, untitled) };
  return [revising(view) ? { ...card, revising: true } : card];
}

/** The comments the person sent on the changes, as a message of theirs with each line it quotes. */
export const askedNote = ({
  at,
  comments,
}: Extract<FeedEvent, { kind: "tailorAsked" }>): FeedItem => ({
  kind: "person",
  at: new Date(at),
  text: comments.map(({ text }) => text).join("\n\n"),
  comments,
});

/** The button after `last` that sends the comments again. A provider's question has its own. */
function pressAfter(last: FeedItem | undefined): NonNullable<CvItem["unanswered"]> {
  if (last?.kind !== "ended" || last.reason === "wentOn") return "later";
  return CONTINUES.includes(last.reason) ? "goOn" : "tryAgain";
}

/** The feed, whose card says that the agent has not answered the comments, and what goes on with them. */
export function withUnanswered(view: JobView, feed: FeedItem[]): FeedItem[] {
  if (revising(view) || lastOnTailoring(view)?.kind !== "tailorAsked") return feed;
  const asked = feed.findLastIndex((item) => item.kind === "person" && item.comments !== undefined);
  const last = feed
    .slice(asked + 1)
    .findLast((item) => item.kind === "ended" || item.kind === "provider");
  const press = pressAfter(last);
  return feed.map((item) =>
    item.kind === "cv" && item.approvedAt === undefined ? { ...item, unanswered: press } : item,
  );
}
