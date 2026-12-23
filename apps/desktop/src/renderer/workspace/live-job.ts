// The Workspace's application from the run a job link started, in the shapes the approved parts
// draw (DESIGN.md): the link the person sent, then each run's line, words, site card, fit card,
// tailored CV, the fill's handoff and ready card (live-fill.ts), held forms (live-held.ts), and notes.
import type { FeedEvent, JobRun, JobView } from "../../shared/job.ts";
import type { TailoredCv } from "../../shared/tailored-cv.ts";
import { isLanguageCode } from "@applycalm/core/languages";
import { type Language, SOURCE_LANGUAGE } from "../../shared/languages.ts";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { atWork } from "../applications/live-record.ts";
import { listed } from "../format.ts";
import type { Application, CvSection, FeedItem, RunEnd, StepRow } from "../preview/model.ts";
import { drivingOf, handoffNotes, type Rows, withFilled, withReadyWaiting } from "./live-fill.ts";
import { linkOnly, tookOverLine, usedIn } from "./live-agent.ts";
import { endOf, type EndingRun, withLeftOver } from "./live-end.ts";
import { fitCard } from "./live-fit.ts";
import { heldLine } from "./live-held.ts";
import { isSent, sentLine } from "./live-sent.ts";
import { sourceOf } from "./pending-picks.ts";
import { isCodexSource } from "./picker-models.ts";
import { answeredCard, questionCard, unansweredQuestions } from "./live-questions.ts";

/** What the feed takes from the page: the name of a job not read yet, and the page's language. */
export interface FeedWords {
  readonly newApplication: string;
  readonly language: Language;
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
  if (event.kind === "tailorApproved") return [{ at, step: "savedPdf", detail: event.file }];
  if (event.kind === "attached") return [{ at, step: "attachedCv", detail: event.file }];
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
    (lines, event) =>
      event.kind === "filled"
        ? withFilled(lines, event)
        : { rows: [...lines.rows, ...stepOf(event)], fields: undefined },
    { rows: [], fields: undefined },
  ).rows,
];

/** One run's line: how long it worked, with its steps, live while it works. */
function lineOf(run: JobRun, now: Date | null): FeedItem {
  const started = date(run.startedAt);
  const ended = run.endedAt === null ? now : date(run.endedAt);
  // Activity tells us a turn is running, but cannot identify it as this saved run.
  if (ended === null) return { kind: "run", at: started, seconds: null, steps: stepsOf(run) };
  const seconds = Math.max(0, Math.round((ended.getTime() - started.getTime()) / 1000));
  const live = run.state === "working" ? { live: true } : {};
  return { kind: "run", at: started, seconds, steps: stepsOf(run), ...live };
}

type CvItem = Extract<FeedItem, { kind: "cv" }>;

const ON_TAILORING: readonly FeedEvent["kind"][] = ["tailor", "tailorAsked", "tailorApproved"];

/** What came last of the changes proposed, the person's comments on them and their approval. */
const lastOnTailoring = (view: JobView) =>
  view.runs.flatMap((run) => run.events).findLast((event) => ON_TAILORING.includes(event.kind))
    ?.kind;

/** Whether the agent works on the person's comments, or is about to. */
const revising = (view: JobView) =>
  (view.working || view.goingOn) && lastOnTailoring(view) === "tailorAsked";

/** How many times the agent proposed changes to the CV. */
export const proposalsIn = (view: JobView | undefined): number =>
  view?.runs.flatMap((run) => run.events).filter((event) => event.kind === "tailor").length ?? 0;

/** The tailored CV's card, each change kept until the person drops it on the card. */
function cvCard(at: Date, card: TailoredCv, language: Language): CvItem {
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
  const { name, headline } = card;
  return {
    kind: "cv",
    at,
    language: isLanguageCode(card.language) ? card.language : SOURCE_LANGUAGE,
    name,
    headline,
    sections,
  };
}

type CvLines = CvSection["lines"];

/** The lines with each change marked kept when the person kept it, by its place, or dropped. */
const keptIn = (lines: CvLines, kept: readonly number[]): CvLines =>
  lines.map((line) =>
    line.change === undefined
      ? line
      : { ...line, change: { ...line.change, kept: kept.includes(line.change.index ?? -1) } },
  );

/** The person's approval settles the card that waits: each change kept or dropped, at its time. */
function approvedCv(items: readonly FeedItem[], at: Date, kept: readonly number[]): FeedItem[] {
  return items.map((item) =>
    item.kind === "cv" && item.approvedAt === undefined
      ? {
          ...item,
          approvedAt: at,
          sections: item.sections.map((section) => ({
            ...section,
            lines: keptIn(section.lines, kept),
          })),
        }
      : item,
  );
}

/** What the feed is built from: the run whose events are read, the page's language and more. */
interface Feeding extends EndingRun {
  readonly retryRefusal: boolean;
  readonly unanswered: ReadonlySet<number>;
  readonly language: Language;
}

/** Why the tailored CV has no card: its saved copy is gone, or it holds an excluded entry. */
function noCardWhy({ view, workOn }: Feeding): RunEnd {
  if (lastOnTailoring(view) === "tailorApproved") return "savedCvGone";
  return workOn ? "excludedCvCard" : "excludedCvLeftWork";
}

/** The card of the changes `event` kept. Later ones took the place of those the person commented on. */
function tailoredNotes(event: FeedEvent, feeding: Feeding): FeedItem[] {
  const { view, language } = feeding;
  const at = date(event.at);
  const latest = view.runs.flatMap((run) => run.events).findLast(({ kind }) => kind === "tailor");
  if (event !== latest) return [];
  if (view.tailored === null) return [{ kind: "ended", at, reason: noCardWhy(feeding) }];
  const card = cvCard(at, view.tailored, language);
  return [revising(view) ? { ...card, revising: true } : card];
}

/** What one event adds to the feed, besides the run's line. An answer changes its card instead. */
function noteOf(event: FeedEvent, feeding: Feeding): FeedItem[] {
  const { view } = feeding;
  const at = date(event.at);
  if (event.kind === "fit") return [fitCard(event, view, closingOf(view) !== undefined)];
  if (event.kind === "tailor") return tailoredNotes(event, feeding);
  if (event.kind === "noCv") return [{ kind: "ended", at, reason: "noCv" }];
  if (event.kind === "agent")
    return [{ kind: "agent", at, text: { en: event.text, ar: event.text } }];
  if (event.kind === "site") return [{ ...event, at, address: withoutScheme(event.address) }];
  if (event.kind === "ended") return endOf(event, feeding);
  if (event.kind === "provider") return [{ ...event, at }];
  if (event.kind === "handoff") return handoffNotes(event, view);
  if (event.kind === "question") return [questionCard(event)];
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
  if (event.kind === "emailDraft")
    return [
      {
        kind: "emailDraft",
        at,
        to: event.to,
        subject: event.subject,
        body: event.body,
        file: event.file,
      },
    ];
  return [];
}

type FitAnswer =
  | { readonly cv: string; readonly chosen: true }
  | { readonly skipped: true }
  | { readonly reopened: true };

const onCard = (event: FeedEvent) => ["fit", "cvChoice", "skip"].includes(event.kind);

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
  if (event.kind === "tailorApproved") return approvedCv(items, date(event.at), event.kept);
  if (event.kind === "answer") return answeredCard(items, event);
  // The question about a provider stays only while nothing came after it.
  if (event.kind === "provider") {
    if (event !== feeding.last) return items;
    const { agent, runs } = feeding.view;
    const last = runs.at(-1);
    const used = last && usedIn(last);
    if (!isCodexSource(sourceOf(agent)) || (used && used.account !== agent.account))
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

/** The feed so far, and how many of the person's messages it shows. */
interface Placed {
  readonly items: FeedItem[];
  readonly shown: number;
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

/** `placed` with the person's messages it does not show yet that were sent before `before`. */
function withMessages(view: JobView, placed: Placed, before?: string): Placed {
  const later = view.messages.findIndex(
    ({ sentAt }, index) => index >= placed.shown && before !== undefined && sentAt >= before,
  );
  const shown = later === -1 ? view.messages.length : later;
  const sent = view.messages
    .slice(placed.shown, shown)
    .map(({ text, sentAt, pictures, documents, otherFiles }): FeedItem => ({
      kind: "person",
      at: date(sentAt),
      text,
      ...(pictures.length === 0 ? {} : { pictures }),
      ...(documents === undefined ? {} : { documents }),
      ...(otherFiles === undefined ? {} : { otherFiles }),
    }));
  return { items: [...placed.items, ...sent], shown };
}

/** When the posting closed, if it closed before the person applied (ARCHITECTURE §6.3). */
function closingOf({ application }: JobView): string | undefined {
  const { status, postingClosedAt } = application;
  if (postingClosedAt === null) return undefined;
  return closedBeforeApplying({ status, postingClosed: date(postingClosedAt) })
    ? postingClosedAt
    : undefined;
}

// A download or a form a page sent is the tab's, not the agent's, so it is no word after the
// provider question.
const TABS_OWN = new Set<FeedEvent["kind"]>(["download", "held", "heldLetGo", "heldEnded"]);
const tabsOwn = (event: FeedEvent) => TABS_OWN.has(event.kind) || isSent(event);

/**
 * What the person started the application with, which the feed opens with: the link they sent, or
 * the words they named the job in, their first message. A link a search found is the agent's step.
 */
function startOf(view: JobView): Placed {
  const { sourceUrl, changedAt } = view.application;
  const searched = view.runs.some((run) =>
    run.events.some((event) => event.kind === "step" && event.step === "foundJob"),
  );
  // The words come first though their search started in the same instant.
  if (sourceUrl === null || searched) {
    const [words] = view.messages;
    return words === undefined
      ? { items: [], shown: 0 }
      : { items: [{ kind: "person", at: date(words.sentAt), text: words.text }], shown: 1 };
  }
  const first = view.runs[0]?.startedAt ?? changedAt;
  return { items: [{ kind: "person", at: date(first), text: sourceUrl }], shown: 0 };
}

/**
 * The feed: what the person started with, then each run with its events, and each message the
 * person wrote at its time, before the first run line or event that came after it (Questions 19).
 * A posting closed before the person applied adds the closing at its time, after every run.
 */
function feedOf(
  view: JobView,
  language: Language,
  now: Date | null,
  unanswered: ReadonlySet<number>,
): FeedItem[] {
  const said = view.runs.at(-1)?.events.filter((event) => !tabsOwn(event));
  const last = said?.at(-1);
  const closing = closingOf(view);
  const retryRefusal =
    !view.working &&
    last?.kind === "ended" &&
    last.reason === "notPublic" &&
    closing === undefined &&
    unanswered.size === 0 &&
    siteOf(view).waiting === undefined;
  const workOn = closing === undefined && atWork(view.application.status);

  // A message sent after the closing waits for it, though the stopped turn's end comes later.
  const upTo = (at: string) => (closing !== undefined && closing < at ? closing : at);
  const placed = view.runs.reduce<Placed>((kept, run, index) => {
    const used = usedIn(run);
    const feeding = {
      view,
      language,
      last,
      unanswered,
      retryRefusal,
      ranPi: used?.pi === true,
      ranCli: used?.cli,
      ranAccount: used?.account ?? null,
      workOn,
    };
    const before = withMessages(view, kept, upTo(run.startedAt));
    const events = run.events.reduce<Placed>(
      (withRun, event) => {
        const { items, shown } = withMessages(view, withRun, upTo(event.at));
        return { items: withEvent(items, event, feeding), shown };
      },
      {
        items: [...before.items, ...tookOverLine(view.runs, index), lineOf(run, now)],
        shown: before.shown,
      },
    );
    const next = view.runs[index + 1]?.startedAt;
    return withHidden(events, run, next === undefined ? closing : upTo(next));
  }, startOf(view));
  if (closing === undefined) {
    const feed = withLeftOver(view, withMessages(view, placed).items);
    return linkOnly(view.agent) && view.application.sourceUrl === null
      ? linkOnlyHistory(feed, view.agent)
      : feed;
  }
  const before = withMessages(view, placed, closing);
  const after = withMessages(view, { items: [], shown: before.shown });
  return [...before.items, { kind: "closed", at: date(closing) }, ...after.items];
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
  view.tailored !== null && lastOnTailoring(view) !== "tailorApproved" && !revising(view);

/** The site the latest card asked about, and whether the person confirmed it, if they did. */
function siteOf(view: JobView): Pick<Application, "site" | "siteConfirmed" | "waiting"> {
  const events = view.runs.flatMap((run) => run.events);
  const at = events.findLastIndex((event) => event.kind === "site");
  const ask = events[at];
  if (ask?.kind !== "site") return { siteConfirmed: false };
  const reply = events.slice(at + 1).find((event) => event.kind === "siteAnswer");
  if (reply?.kind !== "siteAnswer")
    return { site: ask.domain, siteConfirmed: false, waiting: "site" };
  return reply.confirmed ? { site: ask.domain, siteConfirmed: true } : { siteConfirmed: false };
}

/** Whether a prepared pack or email draft is ready for the person to mark as applied. */
const readyByPack = (view: JobView): boolean =>
  view.application.status === "ready" &&
  view.runs.some((run) =>
    run.events.some((event) => event.kind === "pack" || event.kind === "emailDraft"),
  );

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
  return withReadyWaiting({
    id: application.id,
    role: application.role ?? words.newApplication,
    company: application.company ?? "",
    ...siteOf(view),
    ...(fitWaits(view) ? { waiting: "fit" as const } : {}),
    ...(cvWaits(view) ? { waiting: "cvChanges" as const } : {}),
    ...drivingOf(view),
    ...(readyByPack(view) ? { waiting: "ready" as const } : {}),
    ...(unanswered.size > 0 ? { waiting: "question" as const } : {}),
    ...(ranWithOwnSetup(view) ? { ownSetup: true as const } : {}),
    ...(application.route === null ? {} : { route: application.route }),
    ...(application.location === null ? {} : { location: application.location }),
    status: application.status,
    changed: date(application.changedAt),
    ...(application.postingClosedAt === null
      ? {}
      : { postingClosed: date(application.postingClosedAt) }),
    tabs: [],
    feed: feedOf(view, words.language, now, unanswered),
  });
}
