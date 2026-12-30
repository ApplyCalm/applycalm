// The person's message sent into the turn at work, as T3 Code steers one (docs/T3_FEATURES.md §3).
// It is a queued message first, and stays one until the agent shows it has the words, so an error,
// a stop, a quit or a turn that ends in the same moment leaves it for the next turn.
import { isAgents, keepSteered, wordsSaid, wordsToSteer } from "@applycalm/core/message-steer";
import type { QueuedMessage } from "@applycalm/core/messages";
import type { Steer } from "@applycalm/harness-bridge/steer";
import { steerTask } from "@applycalm/harness-bridge/tools/job-task";
import { Effect } from "effect";
import type { JobActivity } from "../shared/job.ts";
import type { TurnRun } from "./job-browser.ts";
import type { TurnFiber } from "./turn-ends.ts";
import { activityOf, refresh, type Runs } from "./job-tools.ts";

/** The turn at work that takes words, and the messages on their way into it, by their numbers. */
export interface TurnSteers {
  readonly run: number;
  readonly steer: Steer;
  readonly pending: Map<number, Promise<boolean>>;
}

export interface Steering {
  /** What the turn of `application` does now, and whether it takes the person's words. */
  readonly activity: (application: number) => JobActivity;
  /** Sends a queued message into the turn at work, and gives whether one took it on. */
  readonly steer: (application: number, of: QueuedMessage) => boolean;
  /** Whether message `message` is on its way into a turn, so its words are out of the queue's hands. */
  readonly onItsWay: (application: number, message: number) => boolean;
}

type Sharing = Pick<Runs, "steers" | "driven" | "working" | "stoppedBy" | "ends" | "options">;

/**
 * Runs the turn of `scope`, which hands `takesWords` a way in once its agent takes words. The turn
 * is over only once each message sent into it is kept as read or left queued, so the turn after it
 * tells the agent the ones left and no other.
 */
export function withSteers<E>(
  runs: Sharing,
  { application, run, allowed }: Pick<TurnRun, "application" | "run" | "allowed">,
  fiber: TurnFiber | undefined,
  turn: (takesWords: (steer: Steer) => void) => Effect.Effect<string, E>,
): Effect.Effect<string, E> {
  // The person can remove the phone while the turn reads the messages for its first prompt.
  if (allowed?.() === false) {
    if (fiber && !runs.stoppedBy.has(fiber)) runs.stoppedBy.set(fiber, "byPerson");
    return Effect.interrupt;
  }
  const pending: TurnSteers["pending"] = new Map();
  const takesWords = (steer: Steer) => {
    runs.steers.set(application, { run, steer, pending });
    refresh(runs.options, application);
  };
  const over = async () => {
    if (runs.steers.get(application)?.pending === pending) runs.steers.delete(application);
    await Promise.all(pending.values());
  };
  return turn(takesWords).pipe(Effect.ensuring(Effect.promise(over)));
}

/** Takes down the way into the turn of `run`, once it is over. */
export function leaveSteers(
  runs: Pick<Runs, "steers">,
  { application, run }: Pick<TurnRun, "application" | "run">,
): void {
  if (runs.steers.get(application)?.run === run) runs.steers.delete(application);
}

/** The turn of `application` that takes words now. One that is stopping, or whose tab the person has, takes none. */
function takingOf(runs: Sharing, application: number): TurnSteers | undefined {
  const fiber = runs.working.get(application);
  const stopping = fiber === undefined || runs.stoppedBy.has(fiber);
  if (stopping || runs.driven.get(application)?.owner.isPersons()) return undefined;
  return runs.steers.get(application);
}

async function sendInto(
  { options }: Sharing,
  application: number,
  { run, steer }: TurnSteers,
  of: QueuedMessage,
): Promise<boolean> {
  const text = await options.workspace(wordsToSteer(application, of));
  if (text === undefined) return false;
  const said = await options.workspace(wordsSaid(application, run));
  const at = await steer(steerTask(text, await options.workspace(isAgents(of))));
  if (at === undefined) return false;
  return options.workspace(keepSteered(application, { ...of, text, run, said, at }));
}

export function steeringOf(runs: Sharing): Steering {
  return {
    activity: (application) => {
      const fiber = runs.working.get(application);
      const steering = [...(runs.steers.get(application)?.pending.keys() ?? [])];
      return {
        ...activityOf(runs, application),
        ...(takingOf(runs, application) === undefined ? {} : { takesWords: true }),
        ...(steering.length === 0 ? {} : { steering }),
        ...(fiber && runs.stoppedBy.has(fiber) ? { stopping: true } : {}),
        ...(fiber && runs.ends.ignoresStop(fiber) ? { ignoresStop: true } : {}),
      };
    },
    steer: (application, { message, sentAt }) => {
      const turn = takingOf(runs, application);
      if (turn === undefined || turn.pending.has(message)) return false;
      const sending = sendInto(runs, application, turn, { message, sentAt })
        .catch((error: unknown) => {
          runs.options.cleanupFailed(error);
          return false;
        })
        .finally(() => {
          turn.pending.delete(message);
          refresh(runs.options, application);
        });
      turn.pending.set(message, sending);
      refresh(runs.options, application);
      return true;
    },
    onItsWay: (application, message) => runs.steers.get(application)?.pending.has(message) ?? false,
  };
}
