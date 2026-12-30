// An application whose usage limit reset while another works, for the tests of the person's yes to go
// on then. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { statusOf } from "@applycalm/core/applications";
import { keepWait, limitLapsed } from "@applycalm/core/limit-waits";
import { limitYesOf } from "@applycalm/core/limit-yes";
import { addRunEvent, endRun, runsOf, startRun } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { askCvChanges } from "../../src/main/cv-ask.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import { limitShown } from "../../src/main/job-view.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { atResetOf } from "../../src/main/limit-stands.ts";
import { agentUsed, runAgent } from "../../src/main/run-agent.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { link, waiting } from "./cv-changes.ts";
import { emptyServer, setup, words } from "./job-run-setup.ts";
import { pressing, type Then } from "./job-line-setup.ts";

export const LIMIT = { timeout: 20_000 };
export const CODEX: Settings = { language: "en", appearance: "light" };
export const CLAUDE: Settings = { ...CODEX, cliModel: "claude/opus" };
const kept: KeptPages = {
  room: () => true,
  waiting: () => 0,
  holders: () => [],
  given: () => undefined,
  turnsTabs: () => [],
  turnIn: () => undefined,
  turnOver: () => undefined,
  shown: () => undefined,
};

const freeTab = () => ({ user: undefined, formHeld: false, persons: () => false });

/** Keeps a run of `application` that ended at the limit of Codex, and the yes for its reset. */
async function limited(workspace: Workspace, application: number) {
  const run = await workspace(startRun(application, "codex"));
  await workspace(addRunEvent(run, agentUsed(runAgent("", CODEX, undefined))));
  const dueAt = new Date(Date.now() - 1000).toISOString();
  const note = { kind: "ended", reason: "usageLimit", resetsAt: dueAt } as const;
  await workspace(endRun(run, "failed", note));
  await workspace(keepWait({ application, afterRun: run, dueAt }));
  return run;
}

interface Looked extends Pick<JobRunOptions, "workspace" | "agentOf"> {
  readonly application: number;
  /** The run that ended at the limit. */
  readonly afterRun: number;
  readonly jobs: ReturnType<typeof jobRuns>;
}

/** What a test reads of the application with the yes, and the sign-in it makes. */
const looksOf = ({ workspace, agentOf, application, afterRun, jobs }: Looked) => ({
  began: async () => (await workspace(runsOf(application))).at(-1)?.id !== afterRun,
  /** Nothing started, and the page offers Continue and says why. */
  leftToPerson: async () => {
    assert.equal((await workspace(runsOf(application))).at(-1)?.id, afterRun);
    assert.equal(await workspace(limitYesOf(application)), undefined);
    assert.deepEqual(await workspace(waitingLine), []);
    assert.equal(await workspace(statusOf(application)), "needs_you");
    assert.equal(await workspace(limitLapsed(application)), true);
  },
  /** What the page says of the yes. */
  shown: async () => limitShown({ workspace, agentOf }, await workspace(storedJob(application))),
  /** Someone signs in to the account `of`. */
  signsIn: (of: string | null) => jobs.accountChanged(({ account }) => account === of),
  /** How the turn that began last ended. */
  ended: async () => {
    const last = (await workspace(runsOf(application))).at(-1);
    const how = last?.events.findLast((event) => event.kind === "ended");
    return how?.kind === "ended" ? how.reason : last?.state;
  },
});

/**
 * The app with one application at work until `release`, and `limited`, whose reset came, with its
 * yes. `goesOn` asks for its turn as the watch does.
 */
export async function app(
  signal: AbortSignal,
  change: Partial<JobRunOptions> = {},
  ends: FakeEnd[] = [],
) {
  const held = await waiting();
  const { folder, application } = held;
  const afterRead: Then = {};
  const workspace = pressing(held.workspace, afterRead);
  const over = Promise.withResolvers<void>();
  signal.addEventListener("abort", () => over.resolve());
  const state = { settings: CODEX, turns: 0, told: 0, places: 1 };
  const script = [...ends, { released: () => over.promise }];
  const base = await setup(workspace, folder, () => {
    state.turns += 1;
    return fakeHarness([], script.shift() ?? {}, async () => {
      state.told += 1;
    });
  });
  const options: JobRunOptions = {
    ...base.options,
    changed: () => undefined,
    agentOf: (pick) => runAgent("", state.settings, pick),
    kept,
    places: () => state.places,
    ...change,
  };
  assert.equal(await askCvChanges(held.files, held.ask), true);
  const afterRun = await limited(workspace, application);
  const jobs = jobRuns(options);
  const until = async (done: () => boolean | Promise<boolean>): Promise<void> => {
    if (await done()) return;
    signal.throwIfAborted();
    await setImmediate();
    return until(done);
  };
  const atReset = atResetOf({ ...options, tab: freeTab }, application, afterRun);
  return {
    workspace,
    /** What the person does right after the line is read next. */
    afterRead,
    state,
    jobs,
    until,
    application,
    afterRun,
    release: over.resolve,
    /** Another application's turn at work, so the next one joins the line. */
    busy: async () => {
      const turn = { application: base.application, link, turn: words(link), tools: emptyServer };
      const going = jobs.turnThenFit(turn);
      await until(() => jobs.working(base.application));
      return { going };
    },
    goesOn: () => jobs.goOnAtReset({ application, link, atReset }, async () => true),
    restarted: () => jobRuns(options),
    ...looksOf({ ...options, workspace, application, afterRun, jobs }),
  };
}

export type App = Awaited<ReturnType<typeof app>>;
