// What the person can press on an application, in the words of the computer's own calls, and
// whether what a press answered still waits (ARCHITECTURE §8). Each names what it answers.
import type { PhoneJob } from "@applycalm/core/phone-link/job";

/** The longest answer the computer takes (the desktop's shared/job.ts). */
export const ANSWER_MAX = 4000;

// A type and not an interface, as only a type passes for the JSON of a call.
type On = { readonly application: string };
type Answered = On & { readonly number: number; readonly save: boolean };

export type Press =
  | {
      readonly name: "answerQuestion";
      readonly input: Answered & ({ readonly text: string } | { readonly choice: "yes" | "no" });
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
        readonly comments: readonly { readonly index: number; readonly text: string }[];
        readonly dropped: readonly number[];
      };
    }
  | {
      readonly name: "keepCvSwitches";
      readonly input: On & { readonly dropped: readonly number[] };
    }
  | {
      readonly name: "tryJobAgain";
      readonly input: On & { readonly searchModel: string | null };
    }
  | {
      readonly name: "stopJob";
      /** The turn at work, or the next one while it waits in the line. */
      readonly input: On & ({ readonly turnId: number } | { readonly inLine: true });
    };

/** Whether the computer keeps other changes as off than `dropped`. */
const keepsOthers = ({ cvChanges }: PhoneJob, dropped: readonly number[]): boolean =>
  cvChanges !== null &&
  (cvChanges.off.length !== dropped.length || cvChanges.off.some((at) => !dropped.includes(at)));

/** Whether what `press` answered waits in `job`, so that the press can be made again. */
export function stillWaits(press: Press, job: PhoneJob): boolean {
  const { name, input } = press;
  if (name === "answerQuestion") return job.questions.some(({ number }) => number === input.number);
  if (name === "answerSite") return job.site?.asked === input.asked;
  if (name === "chooseCv" || name === "skipJob") return job.fit !== null;
  if (name === "tryJobAgain") return job.retry !== null;
  if (name === "stopJob")
    return "inLine" in input ? job.inLine === true : job.turn === input.turnId;
  if (name === "keepCvSwitches") return keepsOthers(job, input.dropped);
  return job.cvChanges?.revision === input.revision;
}
