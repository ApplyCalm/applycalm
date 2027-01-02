// Which cards an application shows on the phone.
import type { PhoneJob } from "../phone-link/job.ts";
import { askedOn } from "./needs.ts";

/** Whether the agent works on the person's comments. While that turn waits in the line, the CV's card
 * can still be answered, as on the desktop. */
export const revising = ({ busy, inLine, cvChanges }: PhoneJob): boolean =>
  busy && inLine !== true && cvChanges?.asked === true;

/** What the application waits for: a stop is over once the next turn waits, and the CV's changes wait
 * for no one while the agent makes new ones. */
export function waitsNow(job: PhoneJob): PhoneJob["waits"] {
  const { waits, inLine } = job;
  return askedOn(waits, inLine) || (waits === "cvChanges" && revising(job)) ? null : waits;
}

/** Whether a filled-in form waits for Submit. An email or a pack that is ready has none. */
export const formReady = (job: PhoneJob): boolean =>
  waitsNow(job) === "ready" && job.made === undefined;

/** Whether to say that the agent stopped, and why. */
export const stopped = ({ busy, ended, retry }: PhoneJob): boolean =>
  !busy && (ended !== null || retry !== null);

/** Whether Try again or Continue sends the person's comments on the CV again. */
export const sendsAgain = (job: PhoneJob): boolean =>
  stopped(job) && job.retry !== null && job.cvChanges?.asked === true;

/** Whether the person has to say if a form they sent arrived. Nobody can say while the agent works on
 * the form again. */
const asksArrived = ({ maybeSent, busy, inLine }: PhoneJob): boolean =>
  maybeSent !== undefined && !(busy && inLine !== true);

/** Whether to lead on to the next application, as nothing of this one waits for the person. */
export function leadsOn(job: PhoneJob): boolean {
  const goesOn = job.settling === true || (stopped(job) && job.ended === null);
  return waitsNow(job) === null && !goesOn && !asksArrived(job);
}

export type HeldForm = NonNullable<PhoneJob["forms"]>[number];

const lastOn = (job: PhoneJob | undefined, tab: number | undefined): HeldForm | undefined =>
  job?.forms?.findLast((form) => form.tab === tab);

/** The form the page of `tab` tried to send last, which waits for its Send it. The job still names
 * the one that went out as `sent` until the computer tells of it again. */
export function heldOn(
  job: PhoneJob | undefined,
  tab: number | undefined,
  sent?: string,
): HeldForm | undefined {
  const last = lastOn(job, tab);
  return last?.form === sent || last?.letGo === true ? undefined : last;
}

/** Whether the person sent a form, of the page of `tab` or earlier, and nobody has said yet whether
 * it arrived. */
export const wentOut = (job: PhoneJob | undefined, tab: number | undefined): boolean =>
  job?.maybeSent !== undefined || lastOn(job, tab)?.letGo === true;

/** Whether a form of the application waits for its Send it. */
const holdsOne = ({ forms = [] }: PhoneJob): boolean => forms.some(({ letGo }) => letGo !== true);

/** Whether the application has a page open, which nobody knows until this connection said it. */
export type HasPage = boolean | "unknown";

/** What the person can go on with on the application's page here, while it `hasPage` open. */
export function inPage(
  job: PhoneJob,
  hasPage: HasPage,
): "ready" | "pack" | "form" | "held" | undefined {
  const waits = waitsNow(job);
  if (hasPage !== true || job.onComputer === true) return undefined;
  if ((waits !== "ready" || job.made === "email") && waits !== "form") return undefined;
  if (holdsOne(job)) return "held";
  return waits === "ready" && !formReady(job) ? "pack" : waits;
}

/** Whether Open the page is the main button of its card, as no other card then has one. */
export const mainInPage = (job: PhoneJob): boolean =>
  !stopped(job) &&
  job.questions.length === 0 &&
  job.site === null &&
  job.fit === null &&
  job.cvChanges === null;

/** Whether the card that sends the person to the computer ends with a look at the page here. */
export function looksOnly(job: PhoneJob, hasPage: HasPage): boolean {
  const waits = waitsNow(job);
  if (hasPage !== true || job.onComputer !== true) return false;
  const filled = waits === "ready" && job.made !== "email";
  return filled || (waits === "form" && (!job.busy || job.inLine === true));
}

/**
 * How to say that a form the person sent may have arrived: alone, as it says all that waits, or
 * beside the card of what waits.
 */
export function maySent(job: PhoneJob, hasPage: HasPage): "alone" | "beside" | undefined {
  if (!asksArrived(job)) return undefined;
  const waits = waitsNow(job);
  const other = waits !== "ready" && waits !== "form" && onComputerOnly(job, hasPage);
  return other || holdsOne(job) ? "beside" : "alone";
}

/** Whether the person can mark the application as applied here: a form that is ready, or one they
 * sent whose site did not say that it arrived. */
export const marksApplied = (job: PhoneJob, hasPage: HasPage): boolean =>
  maySent(job, hasPage) !== undefined || (job.waits === "ready" && inPage(job, hasPage) !== "held");

/** What Mark as applied asks of the computer. */
export const asApplied = (application: string) =>
  ({ name: "moveApplication", input: { application, status: "applied" } }) as const;

/** Whether something waits that has no card here, so the person goes on at the computer. */
export function onComputerOnly(job: PhoneJob, hasPage: HasPage = false): boolean {
  const { questions, site, fit, cvChanges, retry, onComputer } = job;
  const waits = waitsNow(job);
  if (waits === null || waits === "ready" || retry !== null) return false;
  if (inPage(job, hasPage) !== undefined) return false;
  // What the mark is of has no card, whichever others show. A failed turn has no mark.
  if (onComputer === true) return true;
  if (waits === "form" && hasPage === "unknown") return false;
  return questions.length === 0 && site === null && fit === null && cvChanges === null;
}

/** What the card of the agent at work says: what it does, or that it waits for the computer. It
 * works on while a helper asks. */
export function workOf(
  job: PhoneJob,
  hasPage: HasPage = false,
): "onComputer" | "revising" | "starting" | "working" {
  if (onComputerOnly(job, hasPage) && job.waits !== "helper") return "onComputer";
  if (revising(job)) return "revising";
  return job.turn === null ? "starting" : "working";
}

/** Whether nothing of the application waits, runs or has stopped. */
const calm = (job: PhoneJob): boolean =>
  job.waits === null &&
  !job.busy &&
  !stopped(job) &&
  job.questions.length === 0 &&
  job.maybeSent === undefined;

/** Whether the application was sent and is at rest, so what stopped the agent before says no more. */
export const appliedNow = ({ applied, busy, waits }: PhoneJob): boolean =>
  applied === true && !busy && waits === null;

/** Whether the application neither waits for the person nor has anything to tell them. */
export const quiet = (job: PhoneJob): boolean => calm(job) && job.settling !== true;

/** Whether all there is to say is that its next step may still start by itself. */
export const settles = (job: PhoneJob): boolean => calm(job) && job.settling === true;
