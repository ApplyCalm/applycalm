import type { StopJobSchema } from "../shared/job.ts";
import type { JobRuns } from "./job-run.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";

// A slow read must precede the next turn. Stop takes effect immediately, even for
// messages that are still saving and would otherwise start that turn.
export function requestOrder(runs: JobRuns, moves: ReadonlyMap<number, number>) {
  const pending = new Map<number, OneAtATime>();
  const stops = new Map<number, number>();
  async function stop({ application, turnId }: typeof StopJobSchema.Type) {
    const id = Number(application);
    // A late click must also leave the next turn's queued messages alone.
    if (turnId !== undefined && runs.activity(id).turnId !== turnId) return;
    stops.set(id, (stops.get(id) ?? 0) + 1);
    await runs.stop(id);
  }
  async function ordered<T>(application: string, step: (current: () => boolean) => Promise<T>) {
    const id = Number(application);
    const move = moves.get(id);
    const stopped = stops.get(id);
    const current = runs.stillCurrent(id);
    const queue = pending.get(id) ?? oneAtATime();
    pending.set(id, queue);
    const result = queue.inTurn(() =>
      step(() => stops.get(id) === stopped && moves.get(id) === move && current()),
    );
    const last = queue.idle();
    try {
      return await result;
    } finally {
      if (queue.idle() === last) pending.delete(id);
    }
  }
  return { ordered, stop };
}
