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
import { Effect } from "effect";
import { oneAtATime } from "./one-at-a-time.ts";
import { answerOf, requestable } from "./posting-request.ts";
import { cleanup, turnFailure } from "./turn-ends.ts";
import type { Workspace } from "./workspace.ts";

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
  };
}

export interface PostingWatch {
  /** Asks about the posting of `application`, which the person opened, whatever they chose. */
  readonly opened: (application: number) => Promise<void>;
  /** Asks about each posting due now, one at a time, until the check has to wait. */
  readonly sweep: () => Promise<void>;
}

export function postingWatch(options: PostingWatchOptions): PostingWatch {
  const { workspace, background } = options;
  // A posting asked about now is not asked about again until its answer is kept.
  const asking = new Set<number>();
  const ask = async ({ application, address }: Posting) => {
    // A posting whose address is off the web is never asked about, so it stays unchecked.
    const request = requestable(address);
    if (request === undefined) return undefined;
    return workspace(
      keepPostingAnswer(
        application,
        await answerOf(request, playbookFor(options.playbooks, request)),
      ),
    );
  };
  const notify = async (application: number, change: PostingChange | undefined) => {
    if (change === undefined || change === "kept") return;
    // Once the closure is saved, no later check will stop this job.
    await cleanup([
      () => options.changed(application),
      () => (change === "settled" ? options.settle(application) : undefined),
    ]);
  };
  const askOnce = async (application: number, posting: () => Promise<Posting | undefined>) => {
    if (asking.has(application)) return undefined;
    asking.add(application);
    try {
      const found = await posting();
      return found === undefined ? undefined : await ask(found);
    } finally {
      asking.delete(application);
    }
  };
  const sweep = async () => {
    const days = background.checkDays();
    if (days === 0) return;
    const failures: unknown[] = [];
    // A failed stop belongs to one job. If we cannot record answers, stop contacting sites.
    try {
      for (const { application } of await workspace(postingsDue(days))) {
        // The screen may lock halfway. What is left stays due for the next check.
        if (!(await background.mayRun())) break;
        const change = await askOnce(application, () => workspace(postingDue(application, days)));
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
      // An old link can open the list without a matching application.
      const posting = postingToCheck(application).pipe(
        Effect.catchTag("ApplicationNotFound", () => Effect.succeed(undefined)),
      );
      await notify(application, await askOnce(application, () => workspace(posting)));
    },
    sweep: () => sweeps.inTurn(sweep),
  };
}
