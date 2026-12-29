// What became of a press on a search for jobs, also where the computer's answer was lost: the search
// as it is read then tells whether the press came.
import {
  type ChosenStarted,
  type LookNow,
  type PhoneAgent,
  type PhoneLook,
} from "@applycalm/core/phone-link/find-jobs";

/** What the one yes sends: each job with its CV, and the agent the phone named to the person. */
export interface Yes {
  readonly jobs: readonly { readonly job: string; readonly cv: string }[];
  readonly adjust: boolean;
  readonly goOn: boolean;
  readonly to: PhoneAgent;
}

export type LookPress =
  | { readonly kind: "again" }
  | { readonly kind: "stop" }
  | { readonly kind: "no"; readonly job: string; readonly title: string; readonly no: boolean }
  | { readonly kind: "start"; readonly yes: Yes };

/**
 * What the person has to know about their last press:
 * - `lost`: the connection ended before the computer answered, and the search is not read since.
 * - `notArrived`: the search is as it was, so the press can be made again.
 * - `notTaken`: the computer refused it.
 * - `busy`: the computer is at work on `search`.
 * - `haveNow`: the answer was lost, and `count` of the jobs had an application when it was read again.
 * - `saidNo`: the job went to Left out, and can come back.
 * - The rest is what the one yes came to.
 */
export type LookTold =
  | { readonly kind: "lost" | "notArrived" | "notTaken" }
  | { readonly kind: "busy"; readonly search: string }
  | { readonly kind: "saidNo"; readonly job: string; readonly title: string }
  | { readonly kind: "haveNow"; readonly count: number }
  | ChosenStarted;

const WORKS: readonly LookNow[] = ["searching", "reading", "comparing"];

/** Whether the computer opens, reads or compares something for the search now. */
export const isAtWork = ({ opening, now }: Pick<PhoneLook, "opening" | "now">): boolean =>
  opening === true || WORKS.includes(now);

const jobIn = ({ jobs }: PhoneLook, job: string) => jobs.find(({ id }) => id === job);

/**
 * What to say of `press`, whose answer was lost, once the search is read again. `before` is the search
 * as it was at the press.
 */
export function toldAfter(
  press: LookPress,
  before: PhoneLook,
  now: PhoneLook,
): LookTold | undefined {
  if (press.kind === "again") {
    // One whose every page asked for a sign-in ends as well, and read nothing.
    const ended = now.lookedAt !== before.lookedAt || now.endedAt !== before.endedAt;
    const began = isAtWork(now) || ended || now.refused !== before.refused;
    return began ? undefined : { kind: "notArrived" };
  }
  if (press.kind === "stop") return isAtWork(now) ? { kind: "notArrived" } : undefined;
  if (press.kind === "no") {
    const { job, title, no } = press;
    if (jobIn(now, job)?.no !== no) return { kind: "notArrived" };
    return no ? { kind: "saidNo", job, title } : undefined;
  }
  const made = press.yes.jobs.filter(({ job }) => (jobIn(now, job)?.application ?? null) !== null);
  return made.length === 0 ? { kind: "notArrived" } : { kind: "haveNow", count: made.length };
}
