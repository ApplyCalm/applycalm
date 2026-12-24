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

/** Whether something waits that has no card here, so the person goes on at the computer. */
export function onComputerOnly(job: PhoneJob): boolean {
  const { questions, site, fit, cvChanges, retry, onComputer } = job;
  const waits = waitsNow(job);
  if (waits === null || waits === "ready" || retry !== null) return false;
  // What the mark is of has no card, whichever others show. A failed turn has no mark.
  if (onComputer === true) return true;
  return questions.length === 0 && site === null && fit === null && cvChanges === null;
}

/** What the card of the agent at work says: what it does, or that it waits for the computer. It
 * works on while a helper asks. */
export function workOf(job: PhoneJob): "onComputer" | "revising" | "starting" | "working" {
  if (onComputerOnly(job) && job.waits !== "helper") return "onComputer";
  if (revising(job)) return "revising";
  return job.turn === null ? "starting" : "working";
}

/** Whether the application neither waits for the person nor has anything to tell them. */
export const quiet = (job: PhoneJob): boolean =>
  job.waits === null && !job.busy && !stopped(job) && job.questions.length === 0;
