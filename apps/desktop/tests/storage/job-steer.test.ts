// The person's message sent into the turn at work (docs/T3_FEATURES.md §3): the feed says it waits
// until the agent has it, no later turn is told it again, and one the turn ended before stays
// queued for the next turn, whatever ended it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownMessages } from "@applycalm/core/attachments";
import { lastQueued } from "@applycalm/core/message-steer";
import { keepMessage } from "@applycalm/core/messages";
import { runsOf } from "@applycalm/core/runs";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { personsFromStart } from "@applycalm/browser-engine/owner";
import { jobTurnOf } from "../../src/main/job-next.ts";
import { editQueued, removeQueued } from "../../src/main/job-queued.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { searchScope } from "../../src/main/job-search.ts";
import { steeringOf } from "../../src/main/job-steer.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { emptyServer, inWorkspace, setup } from "./job-run-setup.ts";

// Made-up data only (AGENTS.md, rule 8).
const TEXT = "Lead with the map work.";
const cue = () => Promise.withResolvers<void>();

/** An application whose turns read as `reads` says and end once `ends` resolves, and what they were told. */
async function working(workspace: Workspace, folder: string, end: FakeEnd) {
  const told: string[] = [];
  const hear = async (task: string) => void told.push(task);
  const { options, application, link } = await setup(workspace, folder, () =>
    fakeHarness([], end, hear),
  );
  const takes = cue();
  const runs = sharedRuns(
    {
      ...options,
      changed: (id) => {
        if (runs.steers.has(id)) takes.resolve();
      },
    },
    readerManager(options.changed),
  );
  const { next } = nextTurnsOf(runs, oneAtATime());
  const turn = () =>
    next.runTurn({
      application,
      link,
      turn: jobTurnOf(next, application, link),
      tools: emptyServer,
    });
  const queued = async (text = TEXT) => {
    await workspace(keepMessage(application, text));
    const of = await workspace(lastQueued(application, text));
    assert.ok(of);
    return of;
  };
  const shown = () => workspace(shownMessages(application));
  const steers = steeringOf(runs);
  return { application, told, takes: takes.promise, runs, next, steers, turn, queued, shown };
}

/** How many of the turns' tasks and words sent into them name the message. */
const timesTold = (told: readonly string[]) =>
  told.filter((task) => task.slice(task.lastIndexOf("\n")).includes(`"newMessages":["${TEXT}"]`))
    .length;

void test("a message sent into a turn waits until the agent has it, and no later turn is told it", () =>
  inWorkspace(async (workspace, folder) => {
    const [read, ends] = [cue(), cue()];
    const app = await working(workspace, folder, {
      reads: () => read.promise,
      released: () => ends.promise,
    });
    const { application, steers } = app;
    assert.equal(steers.activity(application).takesWords, undefined);
    const first = app.turn();
    await app.takes;
    assert.equal(steers.activity(application).takesWords, true);
    const of = await app.queued();
    assert.equal(steers.steer(application, of), true);
    // A second press sends nothing twice.
    assert.equal(steers.steer(application, of), false);
    assert.deepEqual(steers.activity(application).steering, [of.message]);
    assert.equal((await app.shown())[0]?.queued, of.message);
    // On its way, it is out of the person's hands.
    const services = { workspace, changed: () => {}, files: { folder }, runs: steers };
    const named = { application: String(application), ...of };
    assert.equal(await editQueued(services, { ...named, text: "Never mind." }), false);
    assert.equal(await removeQueued(services, named), false);
    read.resolve();
    ends.resolve();
    assert.equal(await first, true);
    const [run] = await workspace(runsOf(application));
    const [message] = await app.shown();
    assert.equal(message?.run, run?.id);
    assert.equal(typeof message?.steered?.at, "string");
    assert.deepEqual(steers.activity(application), {
      working: false,
      drives: false,
      personsTab: false,
    });
    await app.turn();
    assert.equal(timesTold(app.told), 1);
  }));

void test("a turn that ends before its agent has the message leaves it queued, and the next turn is told it once", () =>
  inWorkspace(async (workspace, folder) => {
    const ends = cue();
    const app = await working(workspace, folder, {
      reads: () => new Promise(() => {}),
      released: () => ends.promise,
    });
    const first = app.turn();
    await app.takes;
    const of = await app.queued();
    assert.equal(app.steers.steer(app.application, of), true);
    ends.resolve();
    await first;
    assert.equal((await app.shown())[0]?.queued, of.message);
    assert.equal(timesTold(app.told), 0);
    await app.turn();
    assert.equal(timesTold(app.told), 1);
    assert.equal((await app.shown())[0]?.steered, undefined);
  }));

void test("a turn stopped with a message on its way leaves it queued", () =>
  inWorkspace(async (workspace, folder) => {
    const app = await working(workspace, folder, {
      reads: () => new Promise(() => {}),
      waits: true,
    });
    const first = app.turn();
    await app.takes;
    const of = await app.queued();
    assert.equal(app.steers.steer(app.application, of), true);
    const fiber = app.runs.working.get(app.application);
    assert.ok(fiber);
    app.runs.stoppedBy.set(fiber, "byPerson");
    // A turn that is stopping takes no more.
    assert.equal(app.steers.activity(app.application).takesWords, undefined);
    assert.equal(app.steers.steer(app.application, await app.queued("Shorter.")), false);
    await app.runs.ends.stop(fiber);
    await first;
    const queued = (await app.shown()).map(({ queued: id }) => id !== undefined);
    assert.deepEqual(queued, [true, true]);
  }));

void test("a turn whose agent fails with a message on its way leaves it queued", () =>
  inWorkspace(async (workspace, folder) => {
    const fails = cue();
    const app = await working(workspace, folder, {
      reads: () => new Promise(() => {}),
      released: async () => {
        await fails.promise;
        throw new Error("The agent went away");
      },
    });
    const first = app.turn();
    await app.takes;
    const of = await app.queued();
    assert.equal(app.steers.steer(app.application, of), true);
    fails.resolve();
    await assert.rejects(first, /went away/);
    assert.equal((await workspace(runsOf(app.application))).at(-1)?.state, "failed");
    assert.equal((await app.shown())[0]?.queued, of.message);
    assert.equal(timesTold(app.told), 0);
  }));

void test("a turn whose tab the person has takes no words", () =>
  inWorkspace(async (workspace, folder) => {
    const ends = cue();
    const app = await working(workspace, folder, {
      reads: () => Promise.resolve(),
      released: () => ends.promise,
    });
    const first = app.turn();
    await app.takes;
    const of = await app.queued();
    const driven = { turnId: 1, owner: personsFromStart(), run: 1 };
    app.runs.driven.set(app.application, driven);
    assert.equal(app.steers.activity(app.application).takesWords, undefined);
    assert.equal(app.steers.steer(app.application, of), false);
    app.runs.driven.delete(app.application);
    ends.resolve();
    await first;
  }));

const NAMED = () => Promise.resolve("Orchard Lane");
const NONE = () => Promise.resolve(undefined);
/** Words the person clears between the search's turn and its run. */
const ONCE = (run?: number) => (run === undefined ? NAMED() : NONE());

void test("a search takes no words, as it reads the starting words alone", () =>
  inWorkspace(async (workspace, folder) => {
    const [begun, ends] = [cue(), cue()];
    const app = await working(workspace, folder, {
      reads: () => Promise.resolve(),
      released: () => {
        begun.resolve();
        return ends.promise;
      },
    });
    const search = app.next.runTurn(searchScope(app.next, app.application, NAMED));
    await begun.promise;
    const of = await app.queued();
    assert.equal(app.steers.activity(app.application).working, true);
    assert.equal(app.steers.activity(app.application).takesWords, undefined);
    assert.equal(app.steers.steer(app.application, of), false);
    ends.resolve();
    await search;
    assert.equal(timesTold(app.told), 0);
    assert.equal((await app.shown())[0]?.queued, of.message);
  }));

void test("a search whose words the person cleared while it waited to start is told none of them", () =>
  inWorkspace(async (workspace, folder) => {
    const app = await working(workspace, folder, {
      reads: () => Promise.resolve(),
      released: () => Promise.resolve(),
    });
    const { application, next } = app;
    const runs = async () => (await workspace(runsOf(application))).length;
    // Cleared before its turn came: it takes nothing over and starts no run.
    assert.equal(await next.runTurn(searchScope(next, application, NONE)), false);
    assert.equal(await runs(), 0);
    // Cleared as its run was starting: the run ends with nothing said to the agent.
    assert.equal(await next.runTurn(searchScope(next, application, ONCE)), false);
    assert.equal(await runs(), 1);
    assert.deepEqual(app.told, []);
  }));
