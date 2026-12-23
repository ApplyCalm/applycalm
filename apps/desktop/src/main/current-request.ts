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
  let latest: TurnRequest | undefined;
  const stillCurrent = (application: number): Current => {
    const before = latest;
    const control = runs.control.get(application);
    const stands = () =>
      latest === before || (latest?.application === application ? !latest.continuing : lined);
    const still = () => runs.control.get(application) === control && stands();
    return Object.assign(still, { unsent: unsentSince(runs, application) });
  };
  const takes = (request: TurnRequest) => {
    latest = request;
  };
  return { stillCurrent, takes };
}
