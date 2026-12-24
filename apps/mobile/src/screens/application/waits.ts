// Which cards an application shows on the phone.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { askedOn } from "../need-lines.ts";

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

/** Whether to say that the agent stopped, and why. */
export const stopped = ({ busy, ended, retry }: PhoneJob): boolean =>
  !busy && (ended !== null || retry !== null);

/** Whether Try again or Continue sends the person's comments on the CV again. */
export const sendsAgain = (job: PhoneJob): boolean =>
  stopped(job) && job.retry !== null && job.cvChanges?.asked === true;

/** Whether ApplyCalm holds a form the page of `tab` tried to send, which waits for its Send it. */
export const holds = (job: PhoneJob | undefined, tab: number | undefined): boolean =>
  job?.forms?.some((form) => form.tab === tab) === true;

/** What the person can go on with on the application's page here, while it `hasPage` open. A form
 * that waits for its Send it is still for the computer. */
export function inPage(job: PhoneJob, hasPage: boolean): "ready" | "form" | undefined {
  const waits = waitsNow(job);
  if (!hasPage || job.onComputer === true || (job.forms ?? []).length > 0) return undefined;
  return waits === "ready" || waits === "form" ? waits : undefined;
}

/** Whether something waits that has no card here, so the person goes on at the computer. */
export function onComputerOnly(job: PhoneJob, hasPage = false): boolean {
  const { questions, site, fit, cvChanges, retry, onComputer } = job;
  const waits = waitsNow(job);
  if (waits === null || waits === "ready" || retry !== null) return false;
  if (inPage(job, hasPage) !== undefined) return false;
  // What the mark is of has no card, whichever others show. A failed turn has no mark.
  if (onComputer === true) return true;
  return questions.length === 0 && site === null && fit === null && cvChanges === null;
}

/** What the card of the agent at work says: what it does, or that it waits for the computer. It
 * works on while a helper asks. */
export function workOf(
  job: PhoneJob,
  hasPage = false,
): "onComputer" | "revising" | "starting" | "working" {
  if (onComputerOnly(job, hasPage) && job.waits !== "helper") return "onComputer";
  if (revising(job)) return "revising";
  return job.turn === null ? "starting" : "working";
}

/** Whether the application neither waits for the person nor has anything to tell them. */
export const quiet = (job: PhoneJob): boolean =>
  job.waits === null && !job.busy && !stopped(job) && job.questions.length === 0;
