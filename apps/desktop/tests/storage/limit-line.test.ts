// The person's yes to go on at a reset, with the app's own runs and line: it is for one agent on
// one account until the turn really starts (T3_FEATURES §2). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { chooseAgent } from "@applycalm/core/agent-choices";
import { statusOf } from "@applycalm/core/applications";
import { keepWait, limitLapsed } from "@applycalm/core/limit-waits";
import { endYes, limitYesOf } from "@applycalm/core/limit-yes";
import { addRunEvent, endRun, runsOf, startRun } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { phoneAsker, THE_PAGE } from "../../src/main/asker.ts";
import { askCvChanges } from "../../src/main/cv-ask.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import { limitShown } from "../../src/main/job-view.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { agentStands, atResetOf } from "../../src/main/limit-stands.ts";
import { agentUsed, runAgent } from "../../src/main/run-agent.ts";
import { storedJob } from "../../src/main/stored-job.ts";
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

interface Looked extends Pick<JobRunOptions, "workspace" | "agentOf"> {
  readonly application: number;
  readonly jobs: ReturnType<typeof jobRuns>;
}

/** What a test reads of the application with the yes, and the sign-in it makes. */
const looksOf = ({ workspace, agentOf, application, jobs }: Looked) => ({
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
async function app(signal: AbortSignal, change: Partial<JobRunOptions> = {}, ends: FakeEnd[] = []) {
  const held = await waiting();
  const { workspace, folder, application } = held;
  const over = Promise.withResolvers<void>();
  signal.addEventListener("abort", () => over.resolve());
  const state = { settings: CODEX, turns: 0, told: 0 };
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
    ...looksOf({ ...options, workspace, application, jobs }),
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

type App = Awaited<ReturnType<typeof app>>;
const CHANGES = {
  "changed as the default": async ({ state }: App) => {
    state.settings = CLAUDE;
  },
  "picked for it": ({ workspace, application }: App) =>
    workspace(
      chooseAgent(application, {
        account: null,
        model: null,
        effort: null,
        serviceTier: null,
        cliModel: "claude/opus",
      }),
    ),
};
const PRESSES = [
  ["the computer", "changed as the default", THE_PAGE],
  ["the computer", "picked for it", THE_PAGE],
  ["a phone", "changed as the default", phoneAsker(() => true, 9)],
] as const;
for (const [where, how, asker] of PRESSES)
  void test(`Start now on ${where} is an ask of its own, for an agent ${how}`, LIMIT, async (t) => {
    const at = await app(t.signal);
    const { going } = await at.busy();
    await at.goesOn();
    await CHANGES[how](at);
    const { line } = at.jobs;
    assert.ok(line);
    const starting = line.startNow(at.application, asker);
    // The one at work gives way, so its agent may end.
    at.release();
    assert.equal(await starting, true);
    await going;
    await at.until(async () => (await at.began()) && !at.jobs.goingOn(at.application));
    assert.equal(at.state.turns, 2);
    const events = (await at.workspace(runsOf(at.application))).at(-1)?.events;
    assert.equal(events?.find((event) => event.kind === "agentUsed")?.cli, "claude");
  });

void test("the page can call it off until its turn in the line has a run", LIMIT, async (t) => {
  let press: (() => Promise<void>) | undefined;
  const at = await app(t.signal, {
    signedInSince: async () => {
      await press?.();
      return false;
    },
  });
  const { going } = await at.busy();
  await at.goesOn();
  let offered: string | undefined;
  press = async () => {
    offered = (await at.shown()).limitWait;
    await at.workspace(endYes(at.application));
  };
  at.release();
  await going;
  await at.until(() => offered !== undefined || at.state.turns === 2);
  await at.until(async () => (await at.jobs.line?.view())?.running === null);
  assert.notEqual(offered, undefined, "the page offers to call it off");
  assert.equal(at.state.turns, 1);
  assert.equal(await at.began(), false);
  assert.equal(await at.workspace(statusOf(at.application)), "needs_you");
  assert.equal(await at.workspace(limitLapsed(at.application)), false, "the person ended it");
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

/** An agent that is still being started until `up`, and `starting` once it is. */
function slowStart(signal: AbortSignal) {
  const starting = Promise.withResolvers<void>();
  const up = Promise.withResolvers<void>();
  signal.addEventListener("abort", () => up.resolve());
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  return { end: { starts }, starting: starting.promise, up: up.resolve };
}

void test(
  "a sign-in while the agent of a turn by a yes starts ends the turn before it has its task",
  LIMIT,
  async (t) => {
    const slow = slowStart(t.signal);
    const at = await app(t.signal, {}, [slow.end]);
    const over = at.goesOn();
    await slow.starting;
    at.signsIn(null);
    slow.up();
    await over;
    assert.equal(at.state.told, 0);
    assert.equal(await at.ended(), "byPerson");
  },
);

void test("a sign-in right as the yes is taken for its run starts no agent", LIMIT, async (t) => {
  let signsIn: (() => void) | undefined;
  const at = await app(t.signal, {
    signedInSince: async () => {
      signsIn?.();
      return false;
    },
  });
  signsIn = () => at.signsIn(null);
  await at.goesOn();
  assert.equal(at.state.told, 0);
  assert.equal(await at.ended(), "byPerson");
});

void test("a sign-in to another account leaves a turn by a yes at work", LIMIT, async (t) => {
  const slow = slowStart(t.signal);
  const at = await app(t.signal, {}, [slow.end]);
  const over = at.goesOn();
  await slow.starting;
  at.signsIn("work");
  slow.up();
  at.release();
  await over;
  assert.ok(at.state.told > 0);
  assert.notEqual(await at.ended(), "byPerson");
});

void test("a sign-in ends no turn the person asked for themselves", LIMIT, async (t) => {
  const slow = slowStart(t.signal);
  const at = await app(t.signal, {}, [slow.end]);
  const over = at.jobs.goOn(at.application, link);
  await slow.starting;
  at.signsIn(null);
  slow.up();
  at.release();
  await over;
  assert.ok(at.state.told > 0);
  assert.notEqual(await at.ended(), "byPerson");
});

void test(
  "a new application in the line whose account the person removed starts on no other one",
  LIMIT,
  async (t) => {
    const at = await app(t.signal);
    const work = { id: "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07", name: "Work" };
    at.state.settings = { ...CLAUDE, codexAccounts: [work] };
    const { going } = await at.busy();
    const picked = { account: work.id, model: null, effort: null, serviceTier: null };
    const sent = await at.jobs.send("https://plum-lane.example/jobs/7", null, picked);
    assert.ok(sent.kind === "started");
    const { application } = sent;
    await at.until(async () => (await at.workspace(waitingLine)).length === 1);
    at.state.settings = CLAUDE;
    at.release();
    await going;
    const ends = async () =>
      (await at.workspace(runsOf(application))).flatMap(({ events }) =>
        events.flatMap((event) => (event.kind === "ended" ? [event.reason] : [])),
      );
    await at.until(async () => (await ends()).length > 0);
    assert.deepEqual(await ends(), ["accountRemoved"]);
    // Only the application at work before it ran an agent, and Try again starts none either.
    assert.equal(at.state.turns, 1);
    await at.jobs.goOn(application, "https://plum-lane.example/jobs/7");
    assert.deepEqual(await ends(), ["accountRemoved", "accountRemoved"]);
    assert.equal(at.state.turns, 1);
    // Its page names the pick as removed, which any other pick replaces.
    const { picked: stays } = await at.workspace(storedJob(application));
    assert.deepEqual(stays, picked);
  },
);

void test("a yes for a reset ends once the person removed its account", LIMIT, async (t) => {
  const { workspace, application } = await app(t.signal);
  const work = { id: "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07", name: "Work" };
  const picked = { account: work.id, model: null, effort: null, serviceTier: null };
  const there = runAgent("", { ...CODEX, codexAccounts: [work] }, picked);
  const run = await workspace(startRun(application, "codex"));
  await workspace(addRunEvent(run, agentUsed(there)));
  await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit" }));
  const job = await workspace(storedJob(application));
  assert.equal(await agentStands({}, job, there), true);
  assert.equal(await agentStands({}, job, runAgent("", CODEX, picked)), false);
});
