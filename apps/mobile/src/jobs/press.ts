// What the person can press on an application, in the words of the computer's own calls, and
// whether what a press answered still waits (ARCHITECTURE §8). Each names what it answers.
import type { PhoneJob } from "@applycalm/core/phone-link/job";

/** The longest answer the computer takes (the desktop's shared/job.ts). */
export const ANSWER_MAX = 4000;

// Types and not interfaces, as only a type passes for the JSON of a call.
type On = { readonly application: string };
type Comment = { readonly index: number; readonly text: string };
type Comments = readonly Comment[];
/** What Send comments sends of the CV's changes. */
export interface Commented {
  readonly comments: Comments;
  readonly dropped: readonly number[];
}
type Answered = On & { readonly number: number; readonly save: boolean };

export type Press =
  | {
      readonly name: "answerQuestion";
      readonly input:
        | (Answered & ({ readonly text: string } | { readonly choice: "yes" | "no" }))
        | (On & { readonly number: number; readonly blank: true });
    }
  | {
      readonly name: "answerSite";
      readonly input: On & {
        readonly domain: string;
        readonly asked: string;
        readonly confirmed: boolean;
      };
    }
  | {
      readonly name: "chooseCv";
      readonly input: On & { readonly cv: string; readonly language: string };
    }
  | { readonly name: "skipJob"; readonly input: string }
  | {
      readonly name: "approveCv";
      /** `own` sends the person's own file, and else ApplyCalm's PDF goes. */
      readonly input: On & {
        readonly revision: string;
        readonly kept: readonly number[];
        readonly own: boolean;
      };
    }
  | {
      readonly name: "askCvChanges";
      readonly input: On & {
        readonly revision: string;
        readonly comments: Comments;
        readonly dropped: readonly number[];
      };
    }
  | {
      readonly name: "keepCvSwitches";
      /** `revision` is of the changes it moves the switches of, which another proposal replaces. */
      readonly input: On & { readonly revision: string; readonly dropped: readonly number[] };
    }
  | {
      readonly name: "tryJobAgain";
      readonly input: On & { readonly searchModel: string | null };
    }
  | {
      readonly name: "stopJob";
      /** The turn at work, or the next one while it waits in the line. */
      readonly input: On & ({ readonly turnId: number } | { readonly inLine: true });
    }
  /** Its turn in the line comes now, or next where it has to wait still. */
  | { readonly name: "startWaiting"; readonly input: string }
  | { readonly name: "moveApplication"; readonly input: On & { readonly status: "applied" } };

/** Whether the computer keeps other changes as off than `dropped`. */
export const keepsOthers = ({ cvChanges }: PhoneJob, dropped: readonly number[]): boolean =>
  cvChanges !== null &&
  (cvChanges.off.length !== dropped.length || cvChanges.off.some((at) => !dropped.includes(at)));

export const isIn = (list: Comments, { index, text }: Comment): boolean =>
  list.some((one) => one.index === index && one.text === text);

/** Whether comments whose answer was lost came: the computer holds each, and the switches sent with
 * them, as the same words can come from its own page. One from before it said so never does. */
export function arrived({ comments, dropped }: Commented, job: PhoneJob): boolean {
  const held = job.cvChanges?.comments ?? [];
  return comments.every((one) => isIn(held, one)) && !keepsOthers(job, dropped);
}

/** Whether the CV's changes are still the ones the person read as `revision`. */
export const isRead = ({ cvChanges }: PhoneJob, revision: string): boolean =>
  cvChanges?.revision === revision;

/** Whether what `press` answered waits in `job`, so that the press can be made again. */
export function stillWaits(press: Press, job: PhoneJob): boolean {
  const { name, input } = press;
  if (name === "answerQuestion")
    return job.questions.some(
      (card) =>
        card.number === input.number &&
        (!("blank" in input) || (card.optionalDemographic && !card.yesNo)),
    );
  if (name === "answerSite") return job.site?.asked === input.asked;
  if (name === "chooseCv" || name === "skipJob") return job.fit !== null;
  if (name === "tryJobAgain") return job.retry !== null;
  if (name === "startWaiting") return job.inLine === true;
  if (name === "moveApplication") return job.waits === "ready" || job.maybeSent !== undefined;
  if (name === "stopJob")
    return "inLine" in input ? job.inLine === true : job.turn === input.turnId;
  if (name === "keepCvSwitches") return keepsOthers(job, input.dropped);
  return isRead(job, input.revision);
}
