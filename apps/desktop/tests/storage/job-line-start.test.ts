// The runs with a line (T3_FEATURES §2): a request that waits while another application's turn
// works, and every way that turn's end starts the next. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { statusOf } from "@applycalm/core/applications";
import { changeStatus, runsOf } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { listThreadStates } from "@applycalm/core/threads";
import { moveApplication } from "@applycalm/core/tracking";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { askCvChanges } from "../../src/main/cv-ask.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { link, waiting } from "./cv-changes.ts";
import { emptyServer, setup, words } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };

/** A tab for every application, which no turn of these tests reaches. */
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

/**
 * The agent at work on `first` until `release`, and `answered`, whose comments on its CV changes
 * the person sent meanwhile, so it waits. Its own turn, once it comes, ends at once.
 */
async function besideOne(signal: AbortSignal, change: Partial<JobRunOptions> = {}) {
  const held = await waiting();
  const { workspace, folder, application: answered } = held;
  const over = Promise.withResolvers<void>();
  // A test that failed leaves no turn at work, so its process ends.
  signal.addEventListener("abort", () => over.resolve());
  const working: FakeEnd = { released: () => over.promise };
  const ends = [working];
  const base = await setup(workspace, folder, () => fakeHarness([], ends.shift() ?? {}));
  const first = base.application;
  const jobs = jobRuns({ ...base.options, changed: () => undefined, kept, ...change });
  assert.ok(jobs.line);
  const until = async (done: () => boolean | Promise<boolean>): Promise<void> => {
    if (await done()) return;
    signal.throwIfAborted();
    await setImmediate();
    return until(done);
  };
  const turn = { application: first, link, turn: words(link), tools: emptyServer };
  const going = jobs.turnThenFit(turn);
  await until(() => jobs.working(first));
  assert.equal(await askCvChanges(held.files, held.ask), true);
  const before = (await workspace(runsOf(answered))).length;
  await jobs.goOnUnlessAtWork(answered, link);
  const lastEvent = async (id: number) => (await workspace(runsOf(id))).at(-1)?.events.at(-1);
  const inLine = async () => (await workspace(waitingLine)).map(({ application }) => application);
  return {
    workspace,
    first,
    answered,
    jobs,
    line: jobs.line,
    going,
    until,
    lastEvent,
    inLine,
    release: over.resolve,
    /** Waits until the turn of `answered` began and is over. */
    began: () =>
      until(
        async () => (await workspace(runsOf(answered))).length > before && !jobs.goingOn(answered),
      ),
    runs: async () => (await workspace(runsOf(answered))).length - before,
  };
}

void test(
  "an answer waits its turn, and its turn starts once the other's is over",
  LIMIT,
  async (t) => {
    const { workspace, first, answered, jobs, ...held } = await besideOne(t.signal);
    assert.deepEqual(await held.inLine(), [answered]);
    assert.equal(await held.runs(), 0);
    assert.equal(jobs.working(first), true);
    // It waits, so the page says it goes on, and no note says that nothing took the comments up.
    assert.equal(jobs.goingOn(answered), true);
    assert.equal((await held.lastEvent(answered))?.kind, "tailorAsked");
    assert.equal(await workspace(statusOf(answered)), "in_progress");
    held.release();
    await held.going;
    await held.began();
    assert.deepEqual(await held.inLine(), []);
  },
);

void test(
  "Start now with every place taken goes first, and the one at work works on",
  LIMIT,
  async (t) => {
    const { first, answered, line, jobs, ...held } = await besideOne(t.signal);
    assert.equal(await line.startNow(answered), "first");
    assert.equal(jobs.working(first), true);
    assert.equal(await held.runs(), 0);
    held.release();
    await held.going;
    await held.began();
    const last = await held.lastEvent(first);
    assert.notEqual(last?.kind === "ended" && last.reason, "otherApplication");
    assert.deepEqual(await held.inLine(), []);
  },
);

void test("the person's Stop on the one at work starts the next", LIMIT, async (t) => {
  const { first, jobs, ...held } = await besideOne(t.signal);
  await jobs.stop(first);
  await held.going;
  await held.began();
});

void test("deleting the one at work starts the next", LIMIT, async (t) => {
  const { first, jobs, ...held } = await besideOne(t.signal);
  await jobs.remove(first, async () => undefined);
  await held.going;
  await held.began();
});

void test(
  "an entry the person deletes never starts, and one taken out waits for Continue",
  LIMIT,
  async (t) => {
    const { answered, jobs, line, ...held } = await besideOne(t.signal);
    await line.remove(answered);
    assert.equal(await line.placeOf(answered), "out");
    assert.equal(jobs.goingOn(answered), false);
    await jobs.goOnUnlessAtWork(answered, link);
    assert.equal(await line.placeOf(answered), "waits");
    await jobs.remove(answered, async () => undefined);
    assert.equal(line.waits(answered), false);
    held.release();
    await held.going;
    await line.next();
    assert.equal(await held.runs(), 0);
  },
);

void test("an entry that leaves work leaves the line", LIMIT, async (t) => {
  const { workspace, answered, jobs, ...held } = await besideOne(t.signal);
  const move = () => workspace(moveApplication(answered, "archived"));
  await jobs.leaveWork(answered, move, () => true);
  assert.deepEqual(await held.inLine(), []);
  held.release();
  await held.going;
  assert.equal(await held.runs(), 0);
});

void test(
  "Hand back joins the front while another works, and Send it takes it out",
  LIMIT,
  async (t) => {
    const { answered, jobs, line, workspace, ...held } = await besideOne(t.signal);
    await line.remove(answered);
    const current = jobs.stillCurrent(answered);
    await jobs.handBack(answered, async () => ({ link, current }));
    const [entry] = await workspace(waitingLine);
    assert.deepEqual(entry, { application: answered, handedBack: true });
    jobs.sentByPerson(answered);
    await held.until(async () => (await held.inLine()).length === 0);
    // The tab is the person's, and its Hand back is offered again.
    assert.equal(await line.placeOf(answered), undefined);
    held.release();
    await held.going;
    assert.equal(await held.runs(), 0);
  },
);

void test(
  "an application settled as its turn comes starts nothing and stays settled",
  LIMIT,
  async (t) => {
    // Settled as the app reads which agent it uses, after the line picked it.
    const settling: (() => Promise<unknown>)[] = [];
    const settled: Promise<unknown>[] = [];
    let places = 1;
    const { workspace, answered, line, ...held } = await besideOne(t.signal, {
      places: () => places,
      agentOf: (pick) => {
        const settle = settling.pop();
        if (settle) settled.push(settle());
        return runAgent("", { language: "en", appearance: "light" }, pick);
      },
    });
    settling.push(() => workspace(setSettled(answered, true)));
    places = 2;
    assert.equal(await line.startNow(answered), "started");
    await held.until(() => settled.length > 0);
    await Promise.all(settled);
    held.release();
    await held.going;
    await held.until(async () => (await line.view()).running.length === 0);
    assert.equal(await held.runs(), 0);
    const states = await workspace(listThreadStates);
    const settledAt = states.find((one) => one.applicationId === answered)?.settledAt;
    assert.equal(typeof settledAt, "string");
    assert.deepEqual(await held.inLine(), []);
  },
);

void test("a Hand back the person takes back as it saves waits on them again", LIMIT, async (t) => {
  const { answered, jobs, line, workspace, ...held } = await besideOne(t.signal);
  await line.remove(answered);
  const current = jobs.stillCurrent(answered);
  await jobs.handBack(answered, async () => {
    await workspace(changeStatus(answered, "in_progress", ["needs_you"]));
    jobs.used(answered);
    return { link, current };
  });
  assert.deepEqual(await held.inLine(), []);
  assert.equal(await workspace(statusOf(answered)), "needs_you");
  held.release();
  await held.going;
  assert.equal(await held.runs(), 0);
});

void test("a quit starts nothing more, and the line is kept", LIMIT, async (t) => {
  const { jobs, answered, ...held } = await besideOne(t.signal);
  await jobs.quit();
  await held.going;
  assert.deepEqual(await held.inLine(), [answered]);
  assert.equal(await held.runs(), 0);
});
