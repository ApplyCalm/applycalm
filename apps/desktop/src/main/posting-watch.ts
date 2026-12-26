// The posting watch (ARCHITECTURE §6.3; PRD, Journey B step 10). With no AI, the main process asks
// the job's address whether the posting is still open, when the person opens the application and
// once a day while the app runs, as T3 Code sweeps the pull requests of its threads. The daily
// check waits, or comes less often, as the person chose under Background activity (§6.5).
import {
  keepPostingAnswer,
  type Posting,
  type PostingChange,
  postingDue,
  postingsDue,
  postingToCheck,
} from "@applycalm/core/postings";
import { type Playbook, playbookFor } from "@applycalm/harness-bridge/playbooks";
import { Clock, Effect } from "effect";
import { oneAtATime } from "./one-at-a-time.ts";
import { answerOf, requestable } from "./posting-request.ts";
import { appTraces } from "./traces.ts";
import { cleanup, turnFailure } from "./turn-ends.ts";
import type { Workspace } from "./workspace.ts";

// A site that stays silent this often in a row counts as checked, or it is asked each hour for ever.
const MISSES = 3;
// A wake, an unlock and a plug can each look within minutes. A site that gave no answer is left
// alone this long, so only an hourly look, or the person, asks it again.
const MISS_APART_MS = 30 * 60 * 1000;

type By = "person" | "itself";

/** The requests that no site answered, in memory alone, so a restart counts anew. */
function missCounter() {
  const misses = new Map<number, { readonly times: number; readonly at: number }>();
  return {
    answered: (application: number) => void misses.delete(application),
    /** Whether the site gave no answer so shortly before `now` that it is left alone. */
    recent: (application: number, now: number): boolean => {
      const last = misses.get(application);
      return last !== undefined && Math.abs(now - last.at) < MISS_APART_MS;
    },
    /** Whether this miss is the last one in a row. One for the person counts for nothing. */
    lastMiss: (application: number, at: number, by: By): boolean => {
      const times = (misses.get(application)?.times ?? 0) + (by === "itself" ? 1 : 0);
      if (times < MISSES) misses.set(application, { times, at });
      else misses.delete(application);
      return times >= MISSES;
    },
  };
}

export interface PostingWatchOptions {
  readonly workspace: Workspace;
  /** What each system answers for a closed posting. */
  readonly playbooks: readonly Playbook[];
  /** Stops the agent's work on an application whose posting closed before the person applied. */
  readonly settle: (application: number) => Promise<void>;
  /** Tells the page that the application's posting closed. */
  readonly changed: (application: number) => void;
  /** What the person chose for the check nobody waits for. */
  readonly background: {
    readonly mayRun: () => Promise<boolean>;
    /** The days between two checks of a posting, or 0 for none but `opened`. */
    readonly checkDays: () => number;
    /** False while the computer has no network, when no answer says nothing about the site. */
    readonly online: () => boolean;
  };
}

export interface PostingWatch {
  /** Asks about the posting of `application`, which the person opened, whatever they chose. */
  readonly opened: (application: number) => Promise<void>;
  /** Asks about each posting due now, one at a time, until the check has to wait. */
  readonly sweep: () => Promise<void>;
}

// The person can delete an application at any moment, and an old link can name one that is gone.
const gone = () => Effect.succeed(undefined);

/** Asks about one posting and keeps the answer, for the person who opened it or by itself. */
function asker(options: PostingWatchOptions, misses: ReturnType<typeof missCounter>) {
  const { workspace, playbooks, background } = options;
  // A posting asked about now is not asked about again until its answer is kept.
  const asking = new Set<number>();
  const ask = async ({ application, address }: Posting, by: By) => {
    // A posting whose address is off the web is never asked about, so it stays unchecked.
    const request = requestable(address);
    if (request === undefined) return undefined;
    const asked = answerOf(request, playbookFor(playbooks, request));
    const answer = await appTraces.timed(
      "posting.check",
      by,
      asked,
      (said) => said ?? "unanswered",
    );
    if (answer !== undefined) misses.answered(application);
    // With no answer the job was not checked, so it stays due and the next hour asks again.
    else if (
      !background.online() ||
      !misses.lastMiss(application, await workspace(Clock.currentTimeMillis), by)
    )
      return undefined;
    return workspace(
      keepPostingAnswer(application, answer ?? "other").pipe(
        Effect.catchTag("ApplicationNotFound", gone),
      ),
    );
  };
  return async (application: number, by: By, posting: () => Promise<Posting | undefined>) => {
    if (asking.has(application)) return undefined;
    asking.add(application);
    try {
      const found = await posting();
      return found === undefined ? undefined : await ask(found, by);
    } finally {
      asking.delete(application);
    }
  };
}

export function postingWatch(options: PostingWatchOptions): PostingWatch {
  const { workspace, background } = options;
  const misses = missCounter();
  const askOnce = asker(options, misses);
  /** The posting of `application` while its check is due, by what the person chose last. */
  const dueNow = async (application: number): Promise<Posting | undefined> => {
    const days = background.checkDays();
    if (days === 0) return undefined;
    if (misses.recent(application, await workspace(Clock.currentTimeMillis))) return undefined;
    return workspace(postingDue(application, days));
  };
  const notify = async (application: number, change: PostingChange | undefined) => {
    if (change === undefined || change === "kept") return;
    // Once the closure is saved, no later check will stop this job.
    await cleanup([
      () => options.changed(application),
      () => (change === "settled" ? options.settle(application) : undefined),
    ]);
  };
  const sweep = async () => {
    const days = background.checkDays();
    if (days === 0) return;
    const failures: unknown[] = [];
    // A failed stop belongs to one job. If we cannot record answers, stop contacting sites.
    try {
      for (const { application } of await workspace(postingsDue(days))) {
        if ((await dueNow(application)) === undefined) continue;
        // Asked for each, as the screen may lock halfway. What is left stays due for the next check.
        if (!(await background.mayRun())) break;
        // The person may have opened, archived or deleted it while the computer was asked.
        const change = await askOnce(application, "itself", () => dueNow(application));
        await notify(application, change).catch((error: unknown) => failures.push(error));
      }
    } catch (error) {
      failures.push(error);
    }
    if (failures.length)
      throw turnFailure(failures, "Multiple failures while checking job postings");
  };
  // A check asked for as another ends runs after it, so what waited is never missed.
  const sweeps = oneAtATime();
  return {
    opened: async (application) => {
      const posting = postingToCheck(application).pipe(
        Effect.catchTag("ApplicationNotFound", gone),
      );
      await notify(application, await askOnce(application, "person", () => workspace(posting)));
    },
    sweep: () => sweeps.inTurn(sweep),
  };
}
