// The posting watch (ARCHITECTURE §6.3; PRD, Journey B step 10). With no AI, the main process asks
// the job's address whether the posting is still open, when the person opens the application and
// once a day while the app runs, as T3 Code sweeps the pull requests of its threads.
import {
  keepPostingAnswer,
  type Posting,
  postingsDue,
  postingToCheck,
} from "@applycalm/core/postings";
import { answerOf, requestable } from "./posting-request.ts";
import type { Workspace } from "./workspace.ts";

export interface PostingWatchOptions {
  readonly workspace: Workspace;
  /** Stops the agent's work on an application whose posting closed before the person applied. */
  readonly settle: (application: number) => Promise<void>;
  /** Tells the page that the application's posting closed. */
  readonly changed: (application: number) => void;
}

export interface PostingWatch {
  /** Asks about the posting of `application`, which the person opened. */
  readonly opened: (application: number) => Promise<void>;
  /** Asks about each posting due now, one at a time. */
  readonly sweep: () => Promise<void>;
}

// The daily check looks for a posting due each hour, so each is asked about about once a day.
const SWEEP_MS = 60 * 60 * 1000;

export function postingWatch(options: PostingWatchOptions): PostingWatch {
  const { workspace } = options;
  // A posting asked about now is not asked about again until its answer is kept.
  const asking = new Set<number>();
  const ask = async ({ application, address }: Posting) => {
    // A posting on a restricted site is never asked about, so it stays unchecked.
    const request = requestable(address);
    if (request === undefined) return;
    const change = await workspace(keepPostingAnswer(application, await answerOf(request)));
    if (change === "kept") return;
    options.changed(application);
    if (change === "settled") await options.settle(application);
  };
  const askOnce = async (application: number, posting: () => Promise<Posting | undefined>) => {
    if (asking.has(application)) return;
    asking.add(application);
    try {
      const found = await posting();
      if (found !== undefined) await ask(found);
    } finally {
      asking.delete(application);
    }
  };
  // Each posting is read again just before it is asked about, as the person may have opened it.
  const due = async (application: number) =>
    (await workspace(postingsDue)).find((posting) => posting.application === application);
  return {
    opened: (application) => askOnce(application, () => workspace(postingToCheck(application))),
    sweep: async () => {
      for (const { application } of await workspace(postingsDue))
        await askOnce(application, () => due(application));
    },
  };
}

/** Asks about each posting due now, then looks again each hour while the app runs. */
export function watchDaily(watch: PostingWatch): void {
  void watch.sweep();
  setInterval(() => void watch.sweep(), SWEEP_MS);
}
