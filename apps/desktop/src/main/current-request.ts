// Whether what the person asked still stands by the time its turn starts.
import { unsentSince } from "./fill-control.ts";
import type { Current } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";

export interface TurnRequest {
  readonly application: number;
  readonly continuing: boolean;
}

/**
 * The latest request a turn started for, noted by `takes`. A turn of another application takes a
 * request over only where none waits in a line, as `lined` tells.
 */
export function latestRequest(runs: Pick<Runs, "control" | "sent" | "driven">, lined: boolean) {
  // Each application has its own where they wait in a line, and all have one without it.
  const latest = new Map<number | undefined, TurnRequest>();
  const keyOf = (application: number) => (lined ? application : undefined);
  const stillCurrent = (application: number): Current => {
    const before = latest.get(keyOf(application));
    const control = runs.control.get(application);
    const stands = () => {
      const now = latest.get(keyOf(application));
      return now === before || (now?.application === application && !now.continuing);
    };
    const still = () => runs.control.get(application) === control && stands();
    return Object.assign(still, { unsent: unsentSince(runs, application) });
  };
  const takes = (request: TurnRequest) => {
    latest.set(keyOf(request.application), request);
  };
  return { stillCurrent, takes };
}
