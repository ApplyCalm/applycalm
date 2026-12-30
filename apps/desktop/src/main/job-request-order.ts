import { AT_WORK } from "@applycalm/core/applications";
import { moveApplication, placeOf, undoArchive } from "@applycalm/core/tracking";
import { Effect } from "effect";
import { type Asker, queueOf, THE_PAGE } from "./asker.ts";
import type { Move } from "../shared/record.ts";
import { storedStatus } from "./listed-status.ts";
import { movesReminded } from "./follow-up-watch.ts";
import type { JobServices } from "./job-ipc.ts";
import type { StopJobSchema } from "../shared/stop-job.ts";
import type { Current, JobRuns } from "./job-run.ts";
import { askedBy, currentWhile } from "./fill-control.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { pageWork, untilOver } from "./under-way.ts";

// A slow read must precede the next turn. Stop takes effect immediately, even for
// messages that are still saving and would otherwise start that turn.
export function requestOrder(runs: JobRuns, moves: ReadonlyMap<number, number>) {
  const pending = new Map<number, OneAtATime>();
  const stops = new Map<number, number>();
  async function stop(
    { application, ...what }: typeof StopJobSchema.Type,
    { still, phone }: Asker = THE_PAGE,
  ) {
    const id = Number(application);
    // A quit waits for it, as for the page's own Remove from the line.
    if ("inLine" in what) return untilOver(pageWork, Promise.resolve(runs.line?.remove(id, still)));
    const { turnId, force } = what;
    // A late click must also leave the next turn's queued messages alone.
    if (turnId !== undefined && runs.activity(id).turnId !== turnId) return;
    stops.set(id, (stops.get(id) ?? 0) + 1);
    // A phone has no Force stop, so its Stop forces itself once the turn has not answered it.
    await runs.stop(id, phone === undefined ? force && "forced" : "onPhone");
  }
  /** Hand back keeps the Stop and move counts from before it reads the form's notes. */
  function requested(id: number, asker: Asker) {
    const move = moves.get(id);
    const stopped = stops.get(id);
    const current = runs.stillCurrent(id);
    const stands = () => stops.get(id) === stopped && moves.get(id) === move;
    return askedBy(asker, currentWhile(current, stands));
  }
  async function ordered<T>(
    application: string,
    step: (current: Current) => Promise<T>,
    asker = THE_PAGE,
  ) {
    const id = Number(application);
    const request = requested(id, asker);
    const queue = pending.get(id) ?? oneAtATime();
    pending.set(id, queue);
    const result = queueOf(queue, asker).inTurn(() => step(request));
    const last = queue.idle();
    try {
      return await result;
    } finally {
      if (queue.idle() === last) pending.delete(id);
    }
  }
  return { ordered, stop, requested };
}

// Moves wait for starting turns. A later choice can finish first and must stand.
export async function moved(
  services: Pick<JobServices, "runs" | "workspace" | "settings" | "changed" | "actionFailed">,
  moves: Map<number, number>,
  given: Move,
  asker: Asker = THE_PAGE,
): Promise<boolean> {
  const id = Number(given.application);
  const to = storedStatus(given.status);
  // A phone can be removed while its move waits, so its move counts only as it happens. One that
  // never does must not cancel what the person did on the computer.
  const counts = () => moves.set(id, (moves.get(id) ?? 0) + 1);
  const pages = asker === THE_PAGE;
  if (pages) counts();
  const mine = moves.get(id) ?? 0;
  const latest = () => (moves.get(id) ?? 0) === mine && asker.still();
  const move = async () => {
    if (!pages) counts();
    const moving = movesReminded(services.settings(), id, (day) =>
      Effect.tap(placeOf(id), () => moveApplication(id, to, day)),
    );
    const place = await services.workspace(moving);
    if (to !== "archived") services.runs.archivedFrom.delete(id);
    else if (place.status !== to) services.runs.archivedFrom.set(id, place);
  };
  let kept = true;
  if (AT_WORK.includes(to)) {
    await move();
    services.runs.returnToWork(id);
  } else kept = await services.runs.leaveWork(id, move, latest);
  // The row menu should name a failed save only when the move itself failed.
  try {
    services.changed(id);
  } catch (error) {
    services.actionFailed(error);
  }
  return kept;
}

/** Puts an application the person just archived back, unless they moved it since. */
export async function archiveUndone(
  { runs, workspace, changed }: Pick<JobServices, "runs" | "workspace" | "changed">,
  application: string,
): Promise<boolean> {
  const id = Number(application);
  const place = runs.archivedFrom.get(id);
  if (place === undefined) return false;
  runs.moves.set(id, (runs.moves.get(id) ?? 0) + 1);
  const undone = await workspace(undoArchive(id, place));
  runs.archivedFrom.delete(id);
  if (undone && AT_WORK.includes(place.status)) runs.returnToWork(id);
  if (undone) changed(id);
  return undone;
}
