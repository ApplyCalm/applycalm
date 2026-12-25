// The Workspace's application from the run a job link started, in the shapes the approved parts
// draw (DESIGN.md): the link the person sent, then each run's line, words, site card, fit card,
// tailored CV, the fill's handoff and ready card (live-fill.ts), held forms (live-held.ts), and notes.
import { cvFileShown, isOwnCv } from "@applycalm/core/approved-files";
import type { FeedEvent, JobRun, JobView } from "../../shared/job.ts";
import type { Language } from "../../shared/languages.ts";
import { linkOnly } from "../../shared/shown-agent.ts";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { atWork } from "../applications/live-record.ts";
import type { Application, FeedItem, RunRow, StepRow } from "../preview/model.ts";
import { drivingOf, handoffNotes, type Rows, withFilled, withReadyWaiting } from "./live-fill.ts";
import { detailedRows } from "./live-calls.ts";
import { answeredApproval, approvalCard } from "./live-approvals.ts";
import { ranWith, tookOverLine, usedIn } from "./live-agent.ts";
import { endOf, type EndingRun, withLeftOver } from "./live-end.ts";
import {
  approvedCv,
  askedNote,
  goAheadWaits,
  lastOnTailoring,
  revising,
  tailoredNotes,
  withUnanswered,
} from "./live-cv.ts";
import { fitCard } from "./live-fit.ts";
import { runAside, wordAside } from "./live-asides.ts";
import { forkName } from "./fork-item.ts";
import { forkedLine, isForkStart, withCopies } from "./live-forks.ts";
import { heldLine } from "./live-held.ts";
import { withLook } from "./live-looks.ts";
import { helperNote, helperWaits, placedAt, withHelpers } from "./live-helpers.ts";
import {
  type EntryPlace,
  entriesAt,
  lineAt,
  type MessageAt,
  type Placed,
  placesOf,
  queuedItems,
  rewindOf,
  withMessages,
  withWordsWanted,
} from "./live-messages.ts";
import { siteOf, withChange, withClosed } from "./live-portal.ts";
import { isSent, isWord, sentLine } from "./live-sent.ts";
import { isCodexSource, sourceOf } from "./pending-picks.ts";
import {
  answeredCard,
  questionCard,
  unansweredQuestions,
  withAnswerFiles,
} from "./live-questions.ts";

/**
 * What the feed takes from the page: the name of a job not read yet, the page's language, and
 * whether each run shows the agent's calls too, as the detailed view does.
 */
export interface FeedWords {
  readonly newApplication: string;
  readonly language: Language;
  readonly detailed?: boolean;
}

const date = (iso: string) => new Date(iso);

/** An address as the approved run shows it, with all but its scheme. */
const withoutScheme = (address: string) => {
  const url = URL.parse(address);
  return url === null ? address : `${url.host}${url.pathname}${url.search}${url.hash}`;
};

/** The step an event of the run shows on its line, if it shows one. */
function stepOf(event: FeedEvent): StepRow[] {
  const at = date(event.at);
  if (event.kind === "tailor") return [{ at, step: "wroteCv" }];
  if (event.kind === "tailorApproved")
    return [
      {
        at,
        step: isOwnCv(event.file) ? "approvedOwnCv" : "savedPdf",
        detail: cvFileShown(event.file),
      },
    ];
  if (event.kind === "attached")
    return [{ at, step: "attachedCv", detail: cvFileShown(event.file) }];
  if (event.kind !== "step") return [];
  return [
    {
      at,
      step: event.step,
      ...(event.detail === undefined ? {} : { detail: event.detail }),
      ...(event.step === "foundJob" && event.links?.length ? { links: event.links } : {}),
    },
  ];
}

/** The steps of a run's line, where the fields filled one after another share one row. */
const stepsOf = (run: JobRun): StepRow[] => [
  ...run.events.reduce<Rows>(
    (lines, event) => {
      // Only the detailed view shows a call, so here one between two fields parts them no more.
      if (event.kind === "call") return lines;
      return event.kind === "filled"
        ? withFilled(lines, event)
        : { rows: [...lines.rows, ...stepOf(event)], fields: undefined };
    },
    { rows: [], fields: undefined },
  ).rows,
];

/** One run's line: how long it worked, with its steps, live while it works, and whether it stops. */
function lineOf(run: JobRun, now: Date | null, detailed: boolean, stopping = false): FeedItem {
  const steps: readonly RunRow[] = detailed ? detailedRows(run.events, stepOf) : stepsOf(run);
  const started = date(run.startedAt);
  const ended = run.endedAt === null ? now : date(run.endedAt);
  // Activity tells us a turn is running, but cannot identify it as this saved run.
  if (ended === null) return { kind: "run", at: started, seconds: null, steps };
  const seconds = Math.max(0, Math.round((ended.getTime() - started.getTime()) / 1000));
  if (run.state !== "working") return { kind: "run", at: started, seconds, steps };
  const stops = stopping ? { stopping } : {};
  return { kind: "run", at: started, seconds, steps, live: true, ...stops };
}

/** What the feed is built from: the run whose events are read, the page's language and more. */
interface Feeding extends EndingRun {
  readonly retryRefusal: boolean;
  readonly unanswered: ReadonlySet<number>;
  readonly language: Language;
  /** The name of a job not read yet. */
  readonly untitled: string;
}

/** What one event adds to the feed, besides the run's line. An answer changes its card instead. */
function noteOf(event: FeedEvent, feeding: Feeding): FeedItem[] {
  const { view } = feeding;
  const at = date(event.at);
  if (event.kind === "forked") return [forkedLine(event, view, feeding.untitled)];
  if (event.kind === "fit") return [fitCard(event, view, closingOf(view) !== undefined)];
  if (event.kind === "tailor") return tailoredNotes(event, feeding);
  if (event.kind === "tailorAsked") return [askedNote(event)];
  if (event.kind === "noCv") return [{ kind: "ended", at, reason: "noCv" }];
  if (event.kind === "agent") {
    const run = view.runs.find(({ id }) => id === feeding.run);
    const aside = run && wordAside(view, run, event);
    return [{ kind: "agent", at, text: { en: event.text, ar: event.text }, ...aside }];
  }
  if (event.kind === "site") return [{ ...event, at, address: withoutScheme(event.address) }];
  if (event.kind === "ended") return endOf(event, feeding);
  if (event.kind === "provider") return [{ ...event, at }];
  if (event.kind === "handoff") return handoffNotes(event, view);
  if (event.kind === "question") return [questionCard(event)];
  if (event.kind === "approval") return [approvalCard(event, feeding.run, view)];
  if (event.kind === "held") return [heldLine(event, view)];
  if (event.kind === "missingFiles")
    return event.files.map((file) => ({ kind: "missingFile", at, file }));
  if (isSent(event)) return [sentLine(event, view)];
  if (event.kind === "download") {
    const { file, kept, why } = event;
    return [
      why === undefined
        ? { kind: "download", at, file, kept }
        : { kind: "download", at, file, kept, why },
    ];
  }
  if (event.kind === "pack")
    return [{ kind: "pack", at, file: event.file, answers: event.answers, note: event.note }];
  if (event.kind === "emailDraft") {
    const { to, subject, body, file } = event;
    const draft = { kind: "emailDraft", at, to, subject, body, file } as const;
    return [beforeCard(event, view) ? { ...draft, earlier: true } : draft];
  }
  return [];
}

type FitAnswer =
  | { readonly cv: string; readonly chosen: true }
  | { readonly skipped: true }
  | { readonly reopened: true };

const onCard = (event: FeedEvent) => ["fit", "cvChoice", "skip"].includes(event.kind);

/** Whether the application was given another CV after `event`. */
function beforeCard(event: FeedEvent, view: JobView): boolean {
  const events = view.runs.flatMap((run) => run.events);
  return events.indexOf(event) < events.findLastIndex(onCard);
}

/**
 * Whether the person's Skip leaves its card waiting: Skip archives the application, so an
 * application at work after it, or a card answered after it, was moved back by the person. A
 * posting that closed before they applied settled the card (ARCHITECTURE §6.3).
 */
function reopens(skip: FeedEvent, { view }: Feeding): boolean {
  const last = view.runs.flatMap((run) => run.events).findLast(onCard);
  return last !== skip || (atWork(view.application.status) && closingOf(view) === undefined);
}

/** The person's choice, or Skip, settles the latest fit card that waits. */
function settled(items: readonly FeedItem[], answer: FitAnswer): FeedItem[] {
  const at = items.findLastIndex(
    (item) => item.kind === "fit" && !item.chosen && item.skipped === undefined,
  );
  return items.map((item, index) =>
    index === at && item.kind === "fit" ? { ...item, ...answer } : item,
  );
}

/** What an event does to the feed so far: settles a card, or adds its note. */
function withEvent(items: FeedItem[], event: FeedEvent, feeding: Feeding) {
  if (event.kind === "ended" && event.reason === "notPublic") {
    const closing = closingOf(feeding.view);
    if (closing !== undefined && closing <= event.at) return items;
    // The answer starts the next turn while the application is at work. Keep the reason in the
    // history after the person answers.
    const asked = items.flatMap((item) =>
      item.kind === "question" && item.sentAt === undefined && item.number !== undefined
        ? [item.number]
        : [],
    );
    if (!feeding.retryRefusal || asked.length > 0) {
      const waiting = feeding.workOn && asked.some((number) => feeding.unanswered.has(number));
      const reason = waiting ? "notPublicQuestion" : "notPublicSaved";
      return [...items, { kind: "ended", at: date(event.at), reason } satisfies FeedItem];
    }
  }
  if (event.kind === "siteAnswer") return answered(items, event.confirmed);
  if (event.kind === "cvChoice") return settled(items, { cv: String(event.cv), chosen: true });
  if (event.kind === "skip")
    return settled(items, reopens(event, feeding) ? { reopened: true } : { skipped: true });
  if (event.kind === "tailorApproved")
    return approvedCv(
      items,
      event,
      feeding.view.runs.flatMap((run) => run.events),
    );
  if (event.kind === "answer") return answeredCard(items, event);
  if (event.kind === "approvalAnswer") return answeredApproval(items, event);
  if (event.kind === "lookedAt") return withLook(items, event);
  // The question about a provider stays only while nothing came after it.
  if (event.kind === "provider") {
    if (event !== feeding.last) return items;
    const { agent, runs } = feeding.view;
    const last = runs.at(-1);
    const used = last && usedIn(last);
    const other = !isCodexSource(sourceOf(agent)) || (used && used.account !== agent.account);
    if (other || agent.removed)
      return [
        ...items,
        { kind: "ended", at: date(event.at), reason: "providerChanged" } satisfies FeedItem,
      ];
  }
  return [...items, ...noteOf(event, feeding)];
}

/** The answer folds the latest card that waits into one line. */
function answered(items: readonly FeedItem[], confirmed: boolean): FeedItem[] {
  const at = items.findLastIndex((item) => item.kind === "site" && item.answer === undefined);
  return items.map((item, index) =>
    index === at && item.kind === "site" ? { ...item, answer: confirmed ? "yes" : "no" } : item,
  );
}

/**
 * The feed with `run`'s mark after its events, where it holds events a newer build saved that this
 * build can't show (Next 339). The mark takes its last event's time, so no message comes between,
 * and no later than `until`, the next run's start or the posting's closing.
 */
function withHidden(placed: Placed, run: JobRun, until?: string): Placed {
  if (run.hidden === undefined) return placed;
  const last = run.events.at(-1)?.at ?? run.startedAt;
  const at = date(until !== undefined && until < last ? until : last);
  return { ...placed, items: [...placed.items, { kind: "hidden", at }] };
}

/** Whether a turn can still work on the application: it is at work, and its posting open. */
export const workOnIn = (view: JobView): boolean =>
  closingOf(view) === undefined && atWork(view.application.status);

/** When the posting closed, if it closed before the person applied (ARCHITECTURE §6.3). */
function closingOf({ application }: JobView): string | undefined {
  const { status, postingClosedAt } = application;
  if (postingClosedAt === null) return undefined;
  return closedBeforeApplying({ status, postingClosed: date(postingClosedAt) })
    ? postingClosedAt
    : undefined;
}

/** The words a search started with, as the feed draws them. */
const startedWith = (words: JobView["messages"][number], clears: JobView["clears"] = []) =>
  ({
    kind: "person",
    at: date(words.sentAt),
    text: words.text,
    ...rewindOf(clears, words),
  }) satisfies FeedItem;

/**
 * What the person started the application with, which the feed opens with: the link they sent, or
 * the words they named the job in, their first message. A link a search found is the agent's step.
 * A fork begins with a line of its own.
 */
function startOf(view: JobView): { readonly items: FeedItem[]; readonly words: number } {
  if (isForkStart(view.runs[0])) return { items: [], words: 0 };
  const { sourceUrl, changedAt } = view.application;
  const { suggestedAt } = view;
  const searched = view.runs.some((run) =>
    run.events.some((event) => event.kind === "step" && event.step === "foundJob"),
  );
  // The agent of another application suggested it, so neither its link nor its name is the person's.
  if (suggestedAt !== undefined) {
    const link = sourceUrl === null || searched ? {} : { link: sourceUrl };
    return { items: [{ kind: "suggested", at: date(suggestedAt), ...link }], words: 0 };
  }
  // The words come first though their search started in the same instant.
  if (sourceUrl === null || searched) {
    const [words] = view.messages;
    return words === undefined
      ? { items: [], words: 0 }
      : { items: [startedWith(words, view.clears)], words: 1 };
  }
  const first = view.runs[0]?.startedAt ?? changedAt;
  return { items: [{ kind: "person", at: date(first), text: sourceUrl }], words: 0 };
}

/** The feed with the posting's closing at its time, between the messages before and after it. */
function withClosing(places: readonly MessageAt[], placed: Placed, closing: string): FeedItem[] {
  const before = withMessages(places, placed, { at: closing });
  const after = withMessages(places, { items: [], shown: before.shown });
  return [...before.items, { kind: "closed", at: date(closing) }, ...after.items];
}

/**
 * The feed: what the person started with, then each run with its events, each message of the
 * person's a run read at its place (live-messages.ts). A posting closed before the person applied
 * adds the closing at its time, after every run.
 */
function feedOf(
  view: JobView,
  { language, detailed = false, newApplication: untitled }: FeedWords,
  now: Date | null,
  unanswered: ReadonlySet<number>,
): FeedItem[] {
  const said = view.runs.at(-1)?.events.filter(isWord);
  const last = said?.at(-1);
  const closing = closingOf(view);
  const retryRefusal =
    !view.working &&
    last?.kind === "ended" &&
    last.reason === "notPublic" &&
    closing === undefined &&
    unanswered.size === 0 &&
    siteOf(view).waiting === undefined;
  const workOn = workOnIn(view);

  // A message sent after the closing waits for it, though the stopped turn's end comes later.
  const upTo = (at: string, place?: EntryPlace) =>
    closing !== undefined && closing < at ? { at: closing } : { at, place };
  const clears = view.clears ?? [];
  const start = startOf(view);
  const places = placesOf(view, start.words);
  const placed = view.runs.reduce<Placed>(
    (kept, run, index) => {
      const told = { view, language, untitled, last, unanswered, retryRefusal, workOn };
      const feeding = { ...told, ...ranWith(run) };
      const before = withMessages(places, kept, upTo(run.startedAt, lineAt(clears, run)));
      const entries = withHelpers(view, run);
      const at = entriesAt(clears, run, entries);
      const events = entries.reduce<Placed>(
        (withRun, event, nth) => {
          const place = upTo(placedAt(event), at[nth]);
          const { items, shown } = withMessages(places, withRun, place);
          if ("startedAt" in event) return { items: [...items, helperNote(event, now)], shown };
          return { items: withEvent(items, event, feeding), shown };
        },
        {
          items: [
            ...before.items,
            ...tookOverLine(view.runs, index),
            ...(isForkStart(run)
              ? []
              : [{ ...lineOf(run, now, detailed, view.stopping), ...runAside(view, run) }]),
          ],
          shown: before.shown,
        },
      );
      const next = view.runs[index + 1]?.startedAt;
      return withHidden(events, run, next === undefined ? closing : upTo(next).at);
    },
    { items: start.items, shown: 0 },
  );
  if (closing === undefined) {
    const left = withLeftOver(view, withMessages(places, placed).items);
    const feed = workOn ? withWordsWanted(view, withUnanswered(view, left)) : left;
    return linkOnly(view.agent) && view.application.sourceUrl === null
      ? linkOnlyHistory(feed, view.agent)
      : feed;
  }
  return withClosing(places, placed, closing);
}

// Keep past attempts in the feed. Only the latest one needs directions for the next search.
function linkOnlyHistory(feed: FeedItem[], { cli }: JobView["agent"]): FeedItem[] {
  const link = cli ? { reason: "cliLink" as const, cli } : { reason: "piLink" as const };
  const latest = feed.findLast((item) => item.kind === "ended");
  if (!latest) return feed;
  const history = feed.map((item): FeedItem => {
    if (
      item.kind !== "ended" ||
      !["noPage", "noResults", "piLink", "cliLink", "providerChanged"].includes(item.reason)
    )
      return item;
    return { ...item, ...(item === latest ? link : { reason: "searchEnded" }) };
  });
  return history.some((item) => item.kind === "ended" && item.reason === link.reason)
    ? history
    : [...history, { kind: "ended", at: latest.at, ...link }];
}

/** Whether the latest fit card waits on the person's choice, as again once they moved a skipped one back. */
function fitWaits(view: JobView): boolean {
  if (closingOf(view) !== undefined) return false;
  const last = view.runs.flatMap((run) => run.events).findLast(onCard);
  if (last?.kind === "fit") return true;
  return last?.kind === "skip" && atWork(view.application.status);
}

/** Whether the tailored CV waits on the person's approval, and not on the agent for other changes. */
const cvWaits = (view: JobView): boolean =>
  view.tailored !== null && lastOnTailoring(view)?.kind !== "tailorApproved" && !revising(view);

/** Whether a prepared pack or email draft is ready for the person to mark as applied. */
const readyByPack = (view: JobView): boolean =>
  view.application.status === "ready" &&
  view.runs.some((run) =>
    run.events.some((event) => event.kind === "pack" || event.kind === "emailDraft"),
  );

/** What the agent's first request waits for: an answer, a look at its suggestion, or a yes or a no. */
function approvalWaits({ approvals = [] }: JobView): Pick<Application, "waiting"> {
  const kind = approvals[0]?.ask.kind;
  if (kind === undefined) return {};
  if (kind === "questions") return { waiting: "question" };
  return { waiting: kind === "application" ? "suggestion" : "approval" };
}

/** Whether any run of this application ran with the person's own Codex setup (§3.3). */
const ranWithOwnSetup = (view: JobView): boolean =>
  view.runs.some((run) => run.events.some((event) => event.kind === "ownSetup"));

/**
 * The application `view` holds, as the Workspace draws it at `now`. A job the agent has not read
 * goes by the words' `newApplication`, with no company.
 */
export function applicationOf(view: JobView, words: FeedWords, now: Date | null): Application {
  const { application } = view;
  const unanswered = unansweredQuestions(view);
  const site = siteOf(view);
  const line = withClosed(view, feedOf(view, words, now, unanswered));
  const feed = withCopies(view, line, words.newApplication);
  const feedNow = workOnIn(view) ? withChange(view, feed) : feed;
  const shown: Application = {
    id: application.id,
    role: forkName(view.family, application.id) ?? application.role ?? words.newApplication,
    company: application.company ?? "",
    ...(application.route === null ? {} : { route: application.route }),
    ...site,
    ...(fitWaits(view) ? { waiting: "fit" as const } : {}),
    ...(cvWaits(view) ? { waiting: "cvChanges" as const } : {}),
    ...drivingOf(view),
    ...(goAheadWaits(view) && site.waiting === undefined ? { waiting: "goAhead" as const } : {}),
    ...(site.waiting === "frameSite" ? { waiting: site.waiting } : {}),
    ...(readyByPack(view) ? { waiting: "ready" as const } : {}),
    ...helperWaits(view),
    ...(unanswered.size > 0 ? { waiting: "question" as const } : {}),
    ...approvalWaits(view),
    ...(ranWithOwnSetup(view) ? { ownSetup: true as const } : {}),
    ...(view.family === undefined ? {} : { forks: view.family }),
    ...(application.location === null ? {} : { location: application.location }),
    status: application.status,
    changed: date(application.changedAt),
    ...(application.postingClosedAt === null
      ? {}
      : { postingClosed: date(application.postingClosedAt) }),
    tabs: [],
    feed: [...withAnswerFiles(feedNow, view.answerFiles), ...queuedItems(view)],
  };
  return withReadyWaiting(shown, view.runs);
}
