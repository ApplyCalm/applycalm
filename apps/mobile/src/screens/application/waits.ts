// Which cards an application shows on the phone.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { askedOn } from "../need-lines.ts";

/** What the application waits for, as the list says it: a stop is over once the next turn waits. */
export const waitsNow = ({ waits, inLine }: PhoneJob): PhoneJob["waits"] =>
  askedOn(waits, inLine) ? null : waits;

/** Whether to say that the agent stopped, and why. */
export const stopped = ({ busy, ended, retry }: PhoneJob): boolean =>
  !busy && (ended !== null || retry !== null);

/** Whether something waits that has no card here, so the person goes on at the computer. */
export function onComputerOnly(job: PhoneJob): boolean {
  const { questions, site, retry } = job;
  const waits = waitsNow(job);
  if (waits === null || waits === "ready") return false;
  return questions.length === 0 && site === null && retry === null;
}

/** Whether the application neither waits for the person nor has anything to tell them. */
export const quiet = (job: PhoneJob): boolean =>
  job.waits === null && !job.busy && !stopped(job) && job.questions.length === 0;
