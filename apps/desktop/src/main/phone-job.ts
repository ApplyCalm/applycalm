// The short view of an application that a phone gets: `getJob` of the page, cut down to what the
// phone's cards need. Which card waits is asked of the workspace, as every other part of the app
// asks it.
import { cvFileShown, filesHeld, heldCvFile, isOwnCv } from "@applycalm/core/approved-files";
import { type Attention, canWait } from "@applycalm/core/attention";
import { listKin } from "@applycalm/core/forks";
import { routeOf, waitingFit } from "@applycalm/core/fit";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { keptOff, lastWord, maybeSentIn } from "@applycalm/core/page-waits";
import { waitingQuestions } from "@applycalm/core/questions";
import { waitingAsk } from "@applycalm/core/runs";
import { waitingTailoring } from "@applycalm/core/tailor";
import { askedTailoring } from "@applycalm/core/tailor-ask";
import { Effect } from "effect";
import { proposalOf } from "../shared/cv-ask.ts";
import type { Status } from "../shared/applications.ts";
import type { FeedEvent, JobView } from "../shared/job.ts";
import { phoneHistory } from "./phone-history.ts";
import { onComputer } from "./phone-needs.ts";
import { phoneRetry, type TabNow } from "./phone-retry.ts";
import { phoneStep } from "./phone-step.ts";
import type { WaitsNow } from "./waits-now.ts";
import type { Workspace } from "./workspace.ts";

const NO_CARDS = {
  route: null,
  questions: [],
  site: undefined,
  fit: false,
  tailoring: false,
  asked: undefined,
  atWork: false,
} as const;

/** What waits on the person, as the phone's list of it says. */
const waitsOf = (
  waits: Attention | undefined,
  tabLocked: boolean,
): Pick<PhoneJob, "waits" | "made" | "onComputer"> =>
  waits === undefined
    ? { waits: null }
    : {
        waits: waits.kind,
        ...(waits.made === undefined ? {} : { made: waits.made }),
        ...onComputer(waits, tabLocked),
      };

/** The cards of `application` that wait on the person now. One out of work has none. */
const cardsOf = (application: number) =>
  Effect.gen(function* () {
    if (!(yield* canWait(application))) return NO_CARDS;
    return {
      route: yield* routeOf(application),
      questions: yield* waitingQuestions(application),
      site: (yield* waitingAsk(application))?.ask,
      fit: (yield* waitingFit(application)) !== undefined,
      tailoring: (yield* waitingTailoring(application)) !== undefined,
      asked: yield* askedTailoring(application),
      atWork: true,
    };
  });
type Cards = Effect.Success<ReturnType<typeof cardsOf>>;

type Of<K extends FeedEvent["kind"]> = Extract<FeedEvent, { kind: K }>;

const isOf =
  <K extends FeedEvent["kind"]>(...kinds: readonly K[]) =>
  (event: FeedEvent): event is Of<K> =>
    kinds.some((kind) => kind === event.kind);

function siteCard(events: readonly FeedEvent[], waiting: Cards["site"]): PhoneJob["site"] {
  // The page's view says which form is on Ashby, which the stored question does not.
  const ask = events.findLast(isOf("site"));
  if (waiting === undefined || ask?.at !== waiting.at) return null;
  const { address, domain, at, board, portal, onBoard, framed, ashby } = ask;
  return {
    address,
    domain,
    asked: at,
    ...(board ? { board } : {}),
    ...(portal ? { portal } : {}),
    ...(onBoard ? { onBoard } : {}),
    ...(framed ? { framed } : {}),
    ...(ashby ? { ashby } : {}),
  };
}

function fitCard(view: JobView, events: readonly FeedEvent[]): PhoneJob["fit"] {
  const proposal = events.findLast(isOf("fit"));
  if (proposal === undefined) return null;
  const proposed = String(proposal.cv);
  const gone = view.cvs.find(({ id, removed }) => removed && id === proposed);
  return {
    proposed,
    ...(gone === undefined ? {} : { removed: gone.name }),
    reasons: proposal.reasons,
    strengths: view.fit?.strengths ?? [],
    gaps: view.fit?.gaps ?? [],
    // As the page has it for a job an earlier build recorded.
    language: view.language ?? "en",
    cvs: view.cvs.flatMap(({ id, name, language, title, removed }) =>
      removed ? [] : [{ id, name, language, title }],
    ),
  };
}

/** The person's comments without the lines of the CV they are on. */
const ownWords = ({ comments }: NonNullable<Cards["asked"]>) =>
  comments.map(({ index, text }) => ({ index, text }));

/** Each change before and after. The lines that stay as they were are left out. */
function changesCard(
  { tailored }: JobView,
  events: readonly FeedEvent[],
  asked: Cards["asked"],
): PhoneJob["cvChanges"] {
  if (tailored?.revision === undefined) return null;
  const { revision, language } = tailored;
  const sections = tailored.sections.flatMap(({ heading, lines }) => {
    const changed = lines.flatMap(({ change, ...line }) => (change ? [{ ...line, change }] : []));
    return changed.length === 0 ? [] : [{ heading, lines: changed }];
  });
  const card = {
    revision,
    language,
    sections,
    off: asked?.dropped ?? keptOff(events.findLast(isOf("tailor"))) ?? [],
    proposal: proposalOf(events),
    ...(asked === undefined ? {} : { asked: true as const, comments: ownWords(asked) }),
    pictured: true as const,
  };
  if (tailored.original === undefined) return card;
  const { name, goes, hasText } = tailored.original;
  return { ...card, original: { name, goes, hasText } };
}

/**
 * What the phone hears of the CV the person approved last, unless another waits since. A form that
 * took one of ApplyCalm's files in place of the person's own holds that one.
 */
function approvedCv(events: readonly FeedEvent[]): Pick<PhoneJob, "cvSaved" | "ownSent"> {
  const at = events.findLastIndex(isOf("tailor", "tailorApproved"));
  const last = events[at];
  if (last?.kind !== "tailorApproved") return { cvSaved: false };
  const file = heldCvFile(filesHeld(events.slice(at)), last.file) ?? last.file;
  return { cvSaved: true, ...(isOwnCv(file) ? { ownSent: cvFileShown(file) } : {}) };
}

/** What the tab says now, and which one holds the form `form`, or nothing once it is gone. */
export interface TabsNow extends TabNow {
  readonly tabOf: (form: string) => number | undefined;
  /** Whether the person's own setup keeps every phone off the tabs. */
  readonly locked: boolean;
}

/** The forms the tabs hold for the person's Send it, with where each would go. */
function heldForms(
  view: JobView,
  events: readonly FeedEvent[],
  tab: TabsNow,
): NonNullable<PhoneJob["forms"]> {
  const [open, waiting] = [new Set(view.heldOpen), new Set(view.heldWaiting)];
  // Send it let these go, and their sites have not answered yet.
  const letGo = new Set(events.filter(isOf("heldLetGo")).map(({ form }) => form));
  return events.filter(isOf("held")).flatMap(({ form, site }) => {
    const id = tab.tabOf(form);
    if (id === undefined || !(open.has(form) || waiting.has(form))) return [];
    const gone = letGo.has(form);
    const ready = open.has(form) && !waiting.has(form) && !gone;
    return [{ form, site, tab: id, ready, ...(gone ? { letGo: true as const } : {}) }];
  });
}

const AT_WORK: ReadonlySet<Status> = new Set(["inProgress", "needsYou", "ready"]);

/**
 * The form that may have arrived, from its Send it on, until the person says whether it did or the
 * agent hands one over. A posting that closed settles all else that waits, and this question stays.
 */
function maybeSent(
  events: readonly FeedEvent[],
  { status }: JobView["application"],
): Pick<PhoneJob, "maybeSent"> {
  const at = events.findLastIndex(isOf("maybeSent", "handoff", "applied"));
  const since = events.slice(events[at]?.kind === "maybeSent" ? at : at + 1);
  if (!AT_WORK.has(status) || !maybeSentIn(since)) return {};
  const last = since.findLast(isOf("maybeSent", "heldLetGo"));
  const from =
    last?.kind === "heldLetGo"
      ? events.filter(isOf("held")).find(({ form }) => form === last.form)
      : last;
  return from === undefined ? {} : { maybeSent: { site: from.site } };
}

/** When the person marked the application as applied, while it was not taken back to work since. A
 * page that said it arrived moves it at the time of its own event. */
function markedAt(
  events: readonly FeedEvent[],
  { application: { status }, appliedAt }: JobView,
): string | undefined {
  if (appliedAt === null || status === "inbox" || AT_WORK.has(status)) return undefined;
  const byItself = events.some(({ kind, at }) => kind === "applied" && at === appliedAt);
  return byItself ? undefined : appliedAt;
}

function endedOf(last: FeedEvent | undefined): PhoneJob["ended"] {
  if (last?.kind === "noCv") return { reason: "noCv" };
  if (last?.kind !== "ended") return null;
  const { reason, said } = last;
  const resetsAt = "resetsAt" in last ? last.resetsAt : undefined;
  return {
    reason,
    ...(said === undefined ? {} : { said }),
    ...(resetsAt === undefined ? {} : { resetsAt }),
  };
}

/** The step in hand of the application `waiting` is of. One out of work has none. */
function stepNow(
  events: readonly FeedEvent[],
  now: Pick<PhoneJob, "cvSaved"> &
    ReturnType<typeof waitsOf> &
    Pick<Cards, "atWork" | "route"> & { readonly siteTaken: boolean },
): Pick<PhoneJob, "step"> {
  const { atWork, made, ...rest } = now;
  const step = atWork ? phoneStep(events, { ...rest, made }) : undefined;
  return step === undefined ? {} : { step };
}

/** Where what waits on the person is read: the same answer for the phone's list and its cards. */
export interface JobRead {
  readonly workspace: Workspace;
  readonly waits: WaitsNow;
}

/** What a phone gets of `view`, with `tab` as it is now. */
export async function phoneJob(
  { workspace, waits }: JobRead,
  view: JobView,
  tab: TabsNow,
): Promise<PhoneJob> {
  const { application, runs, turnId } = view;
  const id = Number(application.id);
  const waiting = waitsOf(await waits(id), tab.locked);
  const settling = waiting.waits === null && waits.settling(id);
  const cards = await workspace(cardsOf(id));
  const kin = await workspace(listKin);
  const events = runs.flatMap((run) => run.events);
  const approved = approvedCv(events);
  const inLine = view.waitsInLine === true;
  const busy = view.working || view.goingOn || inLine;
  return {
    application: application.id,
    company: application.company,
    role: kin.get(id)?.name ?? application.role,
    ...waiting,
    ...stepNow(events, { ...cards, ...waiting, ...approved, siteTaken: view.siteTaken === true }),
    busy,
    ...(inLine ? { inLine } : {}),
    turn: (view.working ? turnId : undefined) ?? null,
    retry: await phoneRetry(workspace, view, tab),
    ...(settling && !busy ? { settling } : {}),
    questions: cards.questions.map(
      ({ number, question, draft, saveable, yesNo, optionalDemographic, original, options }) => ({
        number,
        question,
        draft,
        saveable,
        ...(yesNo ? { yesNo } : {}),
        ...(optionalDemographic ? { optionalDemographic } : {}),
        ...(original === undefined ? {} : { original }),
        ...(options === undefined ? {} : { options }),
      }),
    ),
    site: siteCard(events, cards.site),
    fit: cards.fit ? fitCard(view, events) : null,
    cvChanges: cards.tailoring ? changesCard(view, events, cards.asked) : null,
    forms: heldForms(view, events, tab),
    ...maybeSent(events, application),
    ...(application.status === "applied" ? { applied: true } : {}),
    ended: endedOf(lastWord(runs.at(-1)?.events ?? [])),
    ...approved,
    history: phoneHistory(view, markedAt(events, view)),
  };
}
