// The fill turn in the live Workspace (Questions 14): the fields the agent filled one after another
// on one step row, the agent's words when it handed the tab over, the ready card once the form is
// ready to submit, and who drives the tab.
import { filesHeld, heldCvFile } from "@applycalm/core/approved-files";
import {
  byHand,
  formOver,
  maybeSentIn,
  onThisForm,
  pageWaitsAfter,
  readyStands,
} from "@applycalm/core/page-waits";
import type { FeedEvent, JobView } from "../../shared/job.ts";
import { namedCvFile } from "../cv-file.ts";
import type { Application, FeedItem, StepRow } from "../preview/model.ts";
import { siteOf } from "./live-portal.ts";
import { sentSince } from "./live-sent.ts";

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
 * The CV the form holds at the end of `events`: a file the person's last Approve CV saved, once
 * the agent attached it after that to the form that stands now, with no other file in its field since. A letter attached in
 * a field of its own is no CV.
 */
export function heldCv(events: readonly FeedEvent[]) {
  const last = events.findLastIndex((event) => event.kind === "tailorApproved");
  const approval = events[last];
  if (approval?.kind !== "tailorApproved") return {};
  const file = heldCvFile(filesHeld(onThisForm(events.slice(last))), approval.file);
  return file === undefined ? {} : { file: namedCvFile(file) };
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
  const place = all.indexOf(event) + 1;
  const before = all.slice(0, place);
  if (event.reason === "login_required" && event.site !== undefined)
    return [words, { kind: "signIn", at, site: event.site }];
  if (event.reason !== "ready_to_submit") return [words];
  const ready: FeedItem = {
    kind: "ready",
    at,
    ...counts(onThisForm(before)),
    ...heldCv(before),
    ...keptPicture(event, view),
    ...sentSince(all.slice(place), view.application.status),
    // Only a new handoff may say ready once this form is over (live-ready.ts).
    ...(formOver(all.slice(place)) ? { gone: "over" as const } : {}),
  };
  return [words, ready];
}

/**
 * What a form that stands as ready waits on: the person's Submit, or, once its page is gone, to be
 * filled again. A site they took back they confirm first, and a form they may have sent they look
 * into first.
 */
function readyWaits(view: JobView): Pick<Application, "waiting"> {
  if (view.formGone !== true) return { waiting: "ready" };
  if (view.siteTaken === true) return { waiting: "site" };
  const events = eventsOf(view);
  const at = events.findLastIndex((event) => event.kind === "handoff");
  return maybeSentIn(events.slice(at)) ? { waiting: "form" } : { waiting: "refill" };
}

type Driving = Pick<Application, "agentDriving" | "agentReads" | "handBack" | "waiting">;

/** Whether a job link's turn that is due waits for the person's Hand back, as at a sign-in. */
export const pageWaits = (view: JobView): boolean => view.turnDue && pageWaitsAfter(view.runs);

/**
 * Who drives the tab, and what the fill waits on. The agent drives while its turn works, only to
 * read unless the turn fills, and no more once the tab is the person's: it handed the tab over, or
 * a button the guard refused gave it to them. While no turn works, Hand back goes on with a fill
 * that is due, or with a job link's turn that gave the person the tab, as at a sign-in.
 */
export function drivingOf(view: JobView): Driving {
  const handoff = view.runs.at(-1)?.events.findLast((event) => event.kind === "handoff");
  const handed = handoff?.kind === "handoff" ? handoff.reason : undefined;
  // Once the person fills a portal by hand, the pack is what is ready.
  const formReady =
    !view.fillDue &&
    !byHand(view.runs) &&
    // Asked about its site again, the form waits on that card first.
    siteOf(view).waiting !== "site" &&
    readyStands(view.runs);
  const reading = !view.fillDue && pageWaits(view);
  // One that waits in the line has its Hand back, or needs none until its turn is over.
  const idle = !view.working && view.waitsInLine !== true && (view.fillDue || reading);
  return {
    agentDriving: view.working && handed === undefined && !view.personsTab,
    ...(view.working && !view.drives ? { agentReads: true } : {}),
    ...(idle ? { handBack: true } : {}),
    ...(formReady ? readyWaits(view) : {}),
    ...(idle && reading ? { waiting: "page" as const } : {}),
    ...(idle && view.fillDue && handed !== undefined ? { waiting: "form" as const } : {}),
  };
}

/**
 * Whether Hand back would fill the form of `application` again: not at a sign-in, and not once a
 * form of it was sent, as filling it again could send the application twice.
 */
export function fillsAgain({ handBack, waiting, feed }: Application): boolean {
  if (handBack !== true || waiting === "page") return false;
  return !feed.some(
    (item) =>
      item.kind === "applied" ||
      (item.kind === "maybeSent" && item.notArrived !== true) ||
      (item.kind === "held" &&
        item.notApplication !== true &&
        (item.sent !== undefined || item.noAnswer !== undefined)),
  );
}
