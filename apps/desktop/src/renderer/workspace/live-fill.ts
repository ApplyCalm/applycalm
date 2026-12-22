// The fill turn in the live Workspace (Questions 14): the fields the agent filled one after another
// on one step row, the agent's words when it handed the tab over, the ready card once the form is
// ready to submit, and who drives the tab.
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { Application, FeedItem, StepRow } from "../preview/model.ts";

type Filled = Extract<FeedEvent, { kind: "filled" }>;
type Handoff = Extract<FeedEvent, { kind: "handoff" }>;

/** A run's step rows so far, with the names of the fields the last row filled, while it is one. */
export interface Rows {
  readonly rows: readonly StepRow[];
  readonly fields: readonly string[] | undefined;
}

/** The rows with field `event` filled: on the row of fields just before it, or on a new one. */
export function withFilled({ rows, fields }: Rows, event: Filled): Rows {
  const before = fields ?? [];
  const named = event.field === "" || before.includes(event.field);
  const names = named ? before : [...before, event.field];
  const at = fields === undefined ? new Date(event.at) : (rows.at(-1)?.at ?? new Date(event.at));
  const row: StepRow = {
    at,
    step: "filledFields",
    ...(names.length === 0 ? {} : { detail: names.join(", ") }),
  };
  return { rows: [...(fields === undefined ? rows : rows.slice(0, -1)), row], fields: names };
}

const eventsOf = (view: JobView) => view.runs.flatMap((run) => run.events);

/** A filled field's place on the page, so two fields of one name, as two schools, count as two. */
const placeOf = ({ groups = [], field, nth = 0 }: Filled) => JSON.stringify([groups, field, nth]);

/**
 * The fields the agent filled in `events`, each once, and how many took a fact of the profile, a
 * saved answer, or the person's answer on a card.
 */
function counts(events: readonly FeedEvent[]) {
  const from = new Map<string, Filled["from"]>();
  for (const event of events) if (event.kind === "filled") from.set(placeOf(event), event.from);
  const sources = [...from.values()];
  const taking = (source: Filled["from"]) => sources.filter((found) => found === source).length;
  return {
    filled: from.size,
    fromProfile: taking("profile"),
    fromSaved: taking("saved"),
    answered: taking("answered"),
  };
}

/**
 * Where the app kept its picture of the form at `handoff`, once it has one: its run, and how many
 * handoffs came before it there, which a held form's note that goes cannot move.
 */
function keptPicture(handoff: Handoff, view: JobView) {
  const run = view.runs.find((one) => one.events.includes(handoff));
  if (run === undefined) return {};
  const handoffs = run.events.filter((one) => one.kind === "handoff");
  const at = { run: run.id, handoff: handoffs.indexOf(handoff) };
  const kept = view.formPictures.some((one) => one.run === at.run && one.handoff === at.handoff);
  return kept ? { picture: at } : {};
}

/**
 * The CV the form holds at the end of `events`: the file the person's last Approve CV saved, once
 * the agent attached it after that and put no other file in its field since. A letter attached in
 * a field of its own is no CV.
 */
function heldCv(events: readonly FeedEvent[]) {
  const last = events.findLastIndex((event) => event.kind === "tailorApproved");
  const approval = events[last];
  if (approval?.kind !== "tailorApproved") return {};
  const held = new Map<string, string>();
  for (const event of events.slice(last))
    if (event.kind === "attached") held.set(event.field, event.file);
  return [...held.values()].includes(approval.file) ? { file: approval.file } : {};
}

/**
 * What a handoff adds to the feed: the agent's words, and the ready card when the form is ready to
 * submit, with the CV attached when the form takes one. The card shows the form as it was at the handoff, from the events
 * up to it and the picture the app kept then, so a later fill leaves it as it was.
 */
export function handoffNotes(event: Handoff, view: JobView): FeedItem[] {
  const at = new Date(event.at);
  const words: FeedItem = { kind: "agent", at, text: { en: event.message, ar: event.message } };
  const all = eventsOf(view);
  const before = all.slice(0, all.indexOf(event) + 1);
  if (event.reason === "login_required" && event.site !== undefined)
    return [words, { kind: "signIn", at, site: event.site }];
  if (event.reason !== "ready_to_submit") return [words];
  const ready: FeedItem = {
    kind: "ready",
    at,
    ...counts(before),
    ...heldCv(before),
    ...keptPicture(event, view),
  };
  return [words, ready];
}

type Driving = Pick<Application, "agentDriving" | "agentReads" | "handBack" | "waiting">;

/** What a later turn keeps once it got past a sign-in, or ended with a note that says what to do. */
const WENT_ON: readonly FeedEvent["kind"][] = ["site", "noCv", "provider", "ended"];

/**
 * Whether the tab is still the person's in a job link's turn, as at a sign-in, until a later turn
 * goes on. One that read nothing after a Hand back leaves Hand back to press once more, and so
 * does a turn that stopped or failed after it asked (council on #407).
 */
export function pageWaits(view: JobView): boolean {
  const asked = view.runs.findLastIndex((run) => run.events.some(({ kind }) => kind === "handoff"));
  const handoff = view.runs[asked]?.events.findLast((event) => event.kind === "handoff");
  if (!view.turnDue || handoff?.kind !== "handoff" || handoff.reason === "ready_to_submit")
    return false;
  const later = view.runs.slice(asked + 1).flatMap((run) => run.events);
  return !later.some(({ kind }) => WENT_ON.includes(kind));
}

/**
 * Who drives the tab, and what the fill waits on. The agent drives while its turn works, only to
 * read unless the turn fills, and no more once the tab is the person's: it handed the tab over, or
 * a button the guard refused gave it to them. While no turn works, Hand back goes on with a fill
 * that is due, or with a job link's turn that gave the person the tab, as at a sign-in.
 */
export function drivingOf(view: JobView): Driving {
  const handoff = view.runs.at(-1)?.events.findLast((event) => event.kind === "handoff");
  const handed = handoff?.kind === "handoff" ? handoff.reason : undefined;
  const ready = eventsOf(view).findLast((event) => event.kind === "handoff");
  const formReady =
    !view.fillDue && ready?.kind === "handoff" && ready.reason === "ready_to_submit";
  const reading = !view.fillDue && pageWaits(view);
  const idle = !view.working && (view.fillDue || reading);
  return {
    agentDriving: view.working && handed === undefined && !view.personsTab,
    ...(view.working && !view.drives ? { agentReads: true } : {}),
    ...(idle ? { handBack: true } : {}),
    ...(formReady ? { waiting: "ready" as const } : {}),
    ...(idle && reading ? { waiting: "page" as const } : {}),
    ...(idle && view.fillDue && handed !== undefined ? { waiting: "form" as const } : {}),
  };
}

/**
 * `application` with its last ready card marked as the one the form waits on, while it waits as
 * ready, so the screen holds one main action (council on #209).
 */
export function withReadyWaiting(application: Application): Application {
  if (application.waiting !== "ready") return application;
  const last = application.feed.findLastIndex((item) => item.kind === "ready");
  const feed = application.feed.map((item, index) =>
    index === last && item.kind === "ready" ? { ...item, waits: true as const } : item,
  );
  return { ...application, feed };
}
