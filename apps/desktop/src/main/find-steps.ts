// How a step of a look ends: with the look's own end, or at a question to the person with what is
// left to do after it (ARCHITECTURE §6.6).
import type { LookEnd } from "@applycalm/core/job-looks";
import type { LookProblem } from "../shared/find-jobs.ts";
import type { PendingProvider } from "./cv-import-flow.ts";
import type { Unfound } from "./cv-import-run.ts";
import type { TurnHow } from "./find-turns.ts";

/** What is left to do of a look, run once more with the provider the person says yes to. */
export type Rest = (how: TurnHow) => Promise<LookEnd | Asked>;
export interface Asked {
  readonly ask: PendingProvider;
  readonly rest: Rest;
  /** The same for a web search, with what the person looks for by then. */
  readonly anew?: (sought: readonly string[]) => Rest;
  /** Lets go of what `rest` holds, when nobody says yes. */
  readonly lets?: () => void;
  /** What the look goes on with. */
  readonly stage: "searching" | "reading" | "judging";
}

/** How many questions about the postings a press may still ask, whatever it reads. */
export interface Asks {
  left: number;
}
export const newAsks = (): Asks => ({ left: 3 });

type Ended = Exclude<Unfound, { readonly kind: "provider" }>;
type Turned<T> =
  | { readonly kind: "found"; readonly found: T }
  | Ended
  | { readonly kind: "provider"; readonly ask: PendingProvider };

export const failedBy = (problem: LookProblem, resetsAt?: string): LookEnd => ({
  stage: "failed",
  problem,
  ...(resetsAt === undefined ? {} : { resetsAt }),
});

/** How a look ends at a turn that found nothing. */
export function endOf(
  turned: Exclude<Turned<unknown>, { kind: "found" }>,
  goesOn: Omit<Asked, "ask">,
): LookEnd | Asked {
  if (turned.kind === "provider") return { ask: turned.ask, ...goesOn };
  if (turned.kind === "cancelled") return { stage: "stopped" };
  if (turned.kind === "nothing") return failedBy("noAnswer");
  return failedBy(turned.reason, turned.resetsAt);
}
