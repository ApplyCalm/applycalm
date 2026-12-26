// Each turn of an agent as a step of the traces (traces.ts): a job's, an import's, a helper's, a
// search's and a side chat's, as all of them start here.
import { Cause, Effect, Exit } from "effect";
import { reasonOf } from "./cv-import-run.ts";
import { harnessOf } from "./run-agent.ts";
import { type ErrorKind, errorKindOf, type Facts, type TurnStep } from "./trace-spans.ts";
import type { Traces } from "./traces.ts";
import type { HarnessFor } from "./typed-turns.ts";

function kindOf(error: unknown): ErrorKind {
  try {
    return reasonOf(error);
  } catch {
    // An error of the app's own, which rises to the caller of the turn all the same.
    return errorKindOf(error);
  }
}

/** How a turn ended. What the tool said of it can be any words, so only two it uses are known. */
function endOf(exit: Exit.Exit<string, unknown>): Pick<Facts, "outcome" | "error"> {
  if (Exit.isSuccess(exit)) {
    if (exit.value === "completed") return { outcome: "completed" };
    return exit.value === "interrupted"
      ? { outcome: "stopped" }
      : { outcome: "failed", error: "other" };
  }
  return Cause.hasInterruptsOnly(exit.cause)
    ? { outcome: "stopped" }
    : { outcome: "failed", error: kindOf(Cause.squash(exit.cause)) };
}

/** The same harnesses, whose turns the traces tell of while they are on. */
export const tracing =
  <Confirmed>(
    harness: HarnessFor<Confirmed>,
    traces: Pick<Traces, "turn">,
  ): HarnessFor<Confirmed> =>
  (confirmed, ownSetup, picked, of) => {
    const made = harness(confirmed, ownSetup, picked, of);
    const traced = (name: TurnStep, cwd: string, run: Effect.Effect<string, unknown>) =>
      Effect.suspend(() => {
        const end = traces.turn(cwd, name, harnessOf(picked ?? {}));
        return end === undefined
          ? run
          : Effect.onExit(run, (exit) => Effect.sync(() => end(endOf(exit))));
      });
    return {
      runTurn: (turn) => traced("agent.turn", turn.cwd, made.runTurn(turn)),
      runSearch: (turn) => traced("agent.search", turn.cwd, made.runSearch(turn)),
    };
  };
