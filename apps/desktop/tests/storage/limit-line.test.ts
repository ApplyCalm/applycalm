// The person's yes to go on at a reset, with the app's own runs and line: it is for one agent on
// one account until the turn really starts (T3_FEATURES §2). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { statusOf } from "@applycalm/core/applications";
import { keepWait, limitLapsed } from "@applycalm/core/limit-waits";
import { endYes, limitYesOf } from "@applycalm/core/limit-yes";
import { addRunEvent, endRun, runsOf, startRun } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { askCvChanges } from "../../src/main/cv-ask.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { atResetOf } from "../../src/main/limit-stands.ts";
import { agentUsed, runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { link, waiting } from "./cv-changes.ts";
import { emptyServer, setup, words } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };
const CODEX: Settings = { language: "en", appearance: "light" };
const CLAUDE: Settings = { ...CODEX, cliModel: "claude/opus" };
const kept: KeptPages = {
  take: () => undefined,
  room: () => true,
  waiting: () => 0,
  given: () => undefined,
  agentTabs: () => [],
  showsAgents: () => true,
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

/**
 * The app with one application at work until `release`, and `limited`, whose reset came, with its
 * yes. `goesOn` asks for its turn as the watch does.
 */
async function app(signal: AbortSignal, change: Partial<JobRunOptions> = {}) {
  const held = await waiting();
  const { workspace, folder, application } = held;
  const over = Promise.withResolvers<void>();
  signal.addEventListener("abort", () => over.resolve());
  const state = { settings: CODEX, turns: 0 };
  const ends: FakeEnd[] = [{ released: () => over.promise }];
  const base = await setup(workspace, folder, () => {
    state.turns += 1;
    return fakeHarness([], ends.shift() ?? {});
  });
  const options: JobRunOptions = {
    ...base.options,
    changed: () => undefined,
    agentOf: (pick) => runAgent("", state.settings, pick),
    kept,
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
    began: async () => (await workspace(runsOf(application))).at(-1)?.id !== afterRun,
    /** Nothing started, and the page offers Continue and says why. */
    leftToPerson: async () => {
      assert.equal((await workspace(runsOf(application))).at(-1)?.id, afterRun);
      assert.equal(await workspace(limitYesOf(application)), undefined);
      assert.deepEqual(await workspace(waitingLine), []);
      assert.equal(await workspace(statusOf(application)), "needs_you");
      assert.equal(await workspace(limitLapsed(application)), true);
    },
  };
}

void test(
  "one whose reset comes while another works waits in the line and goes on",
  LIMIT,
  async (t) => {
    const at = await app(t.signal);
    const { going } = await at.busy();
    await at.goesOn();
    const [entry] = await at.workspace(waitingLine);
    assert.equal(entry?.limit, at.afterRun);
    assert.equal(await at.workspace(statusOf(at.application)), "in_progress");
    at.release();
    await going;
    await at.until(async () => (await at.began()) && !at.jobs.goingOn(at.application));
    assert.equal(at.state.turns, 2);
    assert.equal(await at.workspace(limitLapsed(at.application)), false);
  },
);

void test("a default agent changed while it waits in the line starts nothing", LIMIT, async (t) => {
  const at = await app(t.signal);
  const { going } = await at.busy();
  await at.goesOn();
  at.state.settings = CLAUDE;
  at.release();
  await going;
  await at.until(() => !at.jobs.goingOn(at.application));
  await at.until(async () => (await at.jobs.line?.view())?.running === null);
  assert.equal(at.state.turns, 1);
  await at.leftToPerson();
});

void test("a restart keeps whom the yes in the line is for", LIMIT, async (t) => {
  const at = await app(t.signal);
  const { going } = await at.busy();
  await at.goesOn();
  const quits = at.jobs.quit();
  at.release();
  await Promise.all([quits, going]);
  at.state.settings = CLAUDE;
  const { line } = at.restarted();
  assert.ok(line);
  const [entry] = (await line.view()).entries;
  assert.equal(entry?.why, "restart");
  await line.goOn();
  await at.until(async () => (await at.workspace(limitYesOf(at.application))) === undefined);
  await at.until(async () => (await line.view()).running === null);
  assert.equal(at.state.turns, 1);
  await at.leftToPerson();
});

void test("a call-off right before the run is kept wins, and no run starts", LIMIT, async (t) => {
  let press: (() => Promise<void>) | undefined;
  const at = await app(t.signal, {
    // Asked after the provider check, as the last thing before the run.
    signedInSince: async () => {
      await press?.();
      return false;
    },
  });
  press = () => at.workspace(endYes(at.application));
  await at.goesOn();
  assert.equal(at.state.turns, 0);
  assert.equal(await at.began(), false);
  assert.equal(await at.workspace(statusOf(at.application)), "needs_you");
  assert.equal(await at.workspace(limitLapsed(at.application)), false, "the person ended it");
});

void test(
  "a sign-in or another agent by the time its turn starts starts nothing",
  LIMIT,
  async (t) => {
    const signedIn = await app(t.signal, { signedInSince: async () => true });
    await signedIn.goesOn();
    assert.equal(await signedIn.began(), false);
    const changed = await app(t.signal);
    changed.state.settings = CLAUDE;
    // `goesOn` skips the check before the queue, as if the change came after it.
    await changed.goesOn();
    assert.equal(await changed.began(), false);
    assert.equal(changed.state.turns, 0);
  },
);
