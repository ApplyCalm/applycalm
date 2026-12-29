// The helpers of the job runs (ARCHITECTURE §3.7): those a turn's agent asks, which its end stops,
// and those the person asks beside the turns, with `@` in the message box.
import { runsOf } from "@applycalm/core/runs";
import type { HelperAsked } from "../shared/helper-calls.ts";
import { providerStore } from "./codex-provider.ts";
import { helperTarget, type TargetSources } from "./helper-targets.ts";
import {
  createHelperRunner,
  type HelperRunnerOptions,
  type ManagedHelperRunner,
  NO_PLACE,
} from "./job-helpers.ts";
import type { TurnRun } from "./job-browser.ts";
import type { Confirmed } from "./job-next.ts";
import type { JobRunOptions } from "./job-run.ts";
import type { Made, Runs } from "./job-tools.ts";
import type { LockedSessions } from "./locked-session.ts";
import { harnessOf, type RunAgent, setupOf } from "./run-agent.ts";
import { jobUnderWay, type Quitting } from "./turn-ends.ts";

export interface HelperOptions {
  /** What a helper may run on when it names a provider: the agent menu and each one's models. */
  readonly targets: Pick<TargetSources, "settings" | "cliFound" | "models"> &
    Pick<HelperRunnerOptions["providers"], "recipient">;
}

/** What each session beside the turns runs from: a helper's, and a question's of a side chat. */
export function sessionsFor(options: JobRunOptions, application: number): LockedSessions {
  return {
    workspace: options.workspace,
    folder: options.folder,
    runs: options.runs,
    // Locked down whatever the person's own setup says, as the session reads their profile.
    harness: (agent, confirmed) =>
      options.harness(confirmed, false, setupOf(agent), { application }),
    providers: {
      read: async (agent) =>
        harnessOf(agent) === "codex" ? providerStore(agent.providerFile).read() : undefined,
      recipient: options.targets.recipient,
    },
    cleanupFailed: options.cleanupFailed,
  };
}

/** What every helper of `application` runs from, whoever asks it. */
function sessionsOf(
  options: JobRunOptions,
  quitting: Quitting,
  application: number,
): Omit<HelperRunnerOptions, "agent" | "parentRun" | "ended" | "target"> {
  return {
    ...sessionsFor(options, application),
    application,
    onChanged: () => options.changed(application),
    quitting: () => quitting.now,
  };
}

/** The runner of the helpers a turn's agent asks, which the turn's end and the person can stop. */
export function turnHelpers(
  runs: Runs,
  { application, run, agent, once, ended }: TurnRun & Partial<Confirmed>,
  made: Made,
): ManagedHelperRunner {
  const { options, quitting } = runs;
  const sessions = sessionsOf(options, quitting, application);
  const runner = createHelperRunner({
    ...sessions,
    agent,
    target: (asked) => helperTarget({ ...options.targets, agentOf: options.agentOf }, agent, asked),
    providers: {
      ...sessions.providers,
      // A yes for this run alone is in no file, and its helpers are part of the run.
      read: async (helper) =>
        (helper.providerFile === agent.providerFile && harnessOf(helper) === "codex"
          ? once
          : undefined) ?? sessions.providers.read(helper),
    },
    parentRun: run,
    ended,
  });
  made.helpers = runner;
  runs.helpers.set(application, runner);
  return runner;
}

export interface PersonHelpers {
  /** Starts a helper on `agent`, whose provider the person agreed to as they sent `task`. */
  readonly ask: (application: number, task: string, agent: RunAgent) => Promise<HelperAsked>;
  /** Stops helper `helper` when the person asked it, and answers whether they did. */
  readonly stopOne: (application: number, helper: number) => Promise<boolean>;
  /** Stops every helper the person asked, of `application` or of all, and waits for its end. */
  readonly stop: (application?: number) => Promise<void>;
  /** Ends each one whose agent was about to get what a site just taken back gave. */
  readonly siteTakenBack: () => Promise<void>;
}

/** The runners of one application's helpers, and the asks whose helper has no id yet. */
interface Beside {
  readonly runners: Map<number, ManagedHelperRunner>;
  readonly asks: Set<Promise<unknown>>;
}

async function askBeside(
  { options, quitting }: { readonly options: JobRunOptions; readonly quitting: Quitting },
  { application, task, agent }: { application: number; task: string; agent: RunAgent },
  { runners }: Beside,
): Promise<HelperAsked> {
  const { workspace } = options;
  const last = (await workspace(runsOf(application))).at(-1);
  if (last === undefined) return "noRun";
  const over = Promise.withResolvers<void>();
  const sessions = sessionsOf(options, quitting, application);
  const runner = createHelperRunner({
    ...sessions,
    agent,
    target: async () => agent,
    parentRun: last.id,
    ended: new AbortController().signal,
    by: "person",
    onChanged: () => {
      over.resolve();
      options.changed(application);
    },
  });
  // A quit or a delete stops the helper, and waits until its end is kept.
  if (quitting.now || quitting.deleted.has(application)) return "changed";
  const asked = await runner.delegate({ task });
  if (!asked.ok && asked.message === NO_PLACE) return "limit";
  if (!asked.ok) throw new Error(asked.message);
  runners.set(asked.taskId, runner);
  const ends = over.promise.then(() => letsGo(runners, asked.taskId));
  void jobUnderWay(quitting, application, ends.catch(options.cleanupFailed));
  options.changed(application);
  return "asked";
}

/** Lets the runner of `helper` go once its end is kept. Until then its own Stop can still save it. */
async function letsGo(runners: Beside["runners"], helper: number): Promise<void> {
  const stands = await runners.get(helper)?.status(helper);
  if (!stands?.ok || stands.status !== "working") runners.delete(helper);
}

/** The helpers the person asks, each with its runner until its end is kept. */
export function personHelpers(options: JobRunOptions, quitting: Quitting): PersonHelpers {
  const kept = new Map<number, Beside>();
  const besideOf = (application: number): Beside => {
    const beside = kept.get(application) ?? { runners: new Map(), asks: new Set() };
    kept.set(application, beside);
    return beside;
  };
  return {
    ask: async (application, task, agent) => {
      const beside = besideOf(application);
      const asking = askBeside({ options, quitting }, { application, task, agent }, beside);
      beside.asks.add(asking);
      try {
        return await asking;
      } finally {
        beside.asks.delete(asking);
      }
    },
    stopOne: async (application, helper) => {
      const { runners, asks } = besideOf(application);
      // The page can show a helper just before its ask answers.
      if (!runners.has(helper)) await Promise.allSettled(asks);
      const runner = runners.get(helper);
      // It fails where the end is not kept, and the runner stays for another Stop.
      await runner?.stopOne(helper);
      runners.delete(helper);
      return runner !== undefined;
    },
    stop: async (application) => {
      const stopping = application === undefined ? [...kept.values()] : [besideOf(application)];
      await Promise.all(stopping.map(({ asks }) => Promise.allSettled(asks)));
      const ending = stopping.flatMap(({ runners }) =>
        [...runners].map(async ([helper, runner]) => {
          await runner.stop();
          await letsGo(runners, helper);
        }),
      );
      await Promise.all(ending);
    },
    siteTakenBack: async () => {
      const runners = [...kept.values()].flatMap((beside) => [...beside.runners.values()]);
      await Promise.all(runners.map((runner) => runner.siteTakenBack()));
    },
  };
}

/** What the person does with an application's helpers. */
export interface HelperActs {
  /** Their Stop on one helper, whoever asked it. The turn at work goes on without it. */
  readonly stopHelper: (application: number, helper: number) => Promise<void>;
  /** Their yes or no to who gets the details through a helper of the turn at work. */
  readonly answerHelper: (application: number, helper: number, allow: boolean) => Promise<void>;
  readonly askHelper: PersonHelpers["ask"];
}

export const helperActs = ({ helpers, beside }: Pick<Runs, "helpers" | "beside">): HelperActs => ({
  stopHelper: async (application, helper) => {
    if (await beside.stopOne(application, helper)) return;
    await helpers.get(application)?.stopOne(helper);
  },
  answerHelper: async (application, helper, allow) =>
    helpers.get(application)?.answer(helper, allow),
  askHelper: beside.ask,
});
