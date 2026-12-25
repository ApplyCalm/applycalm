// When an application goes on by itself after its usage limit, on a real workspace and the tests'
// own clock, with the one timer held by the test. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { chooseAgent } from "@applycalm/core/agent-choices";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { forkApplication } from "@applycalm/core/forks";
import { limitLapsed, limitWaitOf, waitForReset } from "@applycalm/core/limit-waits";
import { limitYesOf, startAtReset } from "@applycalm/core/limit-yes";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { setSnoozed } from "@applycalm/core/threads";
import { moveApplication } from "@applycalm/core/tracking";
import { Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { limitWatch, type LimitWatchOptions } from "../../src/main/limit-watch.ts";
import { agentUsed, runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

const folder = testFolder("limit-watch");
const HOUR = 60 * 60 * 1000;
const NOON = Date.UTC(2026, 11, 3, 12);
const RESET = NOON + 3 * HOUR;
/** How long after the reset the watch goes on. */
const MARGIN = 5000;
const iso = (time: number) => new Date(time).toISOString();

const SETTINGS: Settings = { language: "en", appearance: "light" };
const CLAUDE = { cliModel: "claude/opus" };
const CODEX_PICK = { account: null, model: null, effort: null, serviceTier: null };

/** The timers a watch holds, which run out when the test says so. */
function timers() {
  const held = new Map<number, { readonly run: () => Promise<void>; readonly ms: number }>();
  let made = 0;
  return {
    later: (run: () => Promise<void>, ms: number) => {
      made += 1;
      const mine = made;
      held.set(mine, { run, ms });
      return () => held.delete(mine);
    },
    waits: () => [...held.values()].map(({ ms }) => ms),
    ring: async () => {
      const [entry, ...others] = held.entries();
      assert.ok(entry !== undefined && others.length === 0, "one timer at a time");
      held.delete(entry[0]);
      await entry[1].run();
    },
  };
}

const freshState = () => ({
  settings: SETTINGS,
  went: [] as number[],
  changed: [] as number[],
  failures: [] as unknown[],
  persons: [] as readonly number[],
  gone: false,
  broken: 0,
  /** What the workspace does before anything else is asked of it. */
  before: undefined as (() => Promise<void>) | undefined,
  /** Whether someone signed in to the agent's tool since a time. */
  signedIn: false,
  /** What a turn that goes on does, once it may start. */
  turn: undefined as
    | ((application: number, starts: () => Promise<unknown>) => Promise<void>)
    | undefined,
});

/** The applications of `run`, whose runs end at the limit of the agent `agentOf` gives. */
function applications(run: Workspace, agentOf: LimitWatchOptions["agentOf"]) {
  /** Ends a run of `id` at the limit, on the agent it is due to run with. */
  const reaches = async (id: number, resetsAt = RESET): Promise<number> => {
    const turn = await run(startRun(id, "codex"));
    await run(addRunEvent(turn, agentUsed(agentOf(undefined))));
    const said = "You've hit your usage limit.";
    const note = { kind: "ended", reason: "usageLimit", said, resetsAt: iso(resetsAt) } as const;
    await run(endRun(turn, "failed", note));
    return turn;
  };
  const link = (name: string) =>
    run(
      addApplication({
        company: name,
        roleTitle: "Map designer",
        location: null,
        sourceUrl: `https://${name.toLowerCase()}.example/jobs/1`,
        status: "in_progress",
      }),
    );
  /** An application at its limit, which waits for the reset by the person's yes. */
  const waiting = async (name: string, resetsAt = RESET) => {
    const id = await link(name);
    assert.equal(await run(waitForReset(id, await reaches(id, resetsAt))), true);
    return id;
  };
  return { reaches, link, waiting };
}

function deskOf(run: Workspace, at: string, setTime: (time: number) => Promise<void>) {
  const state = freshState();
  const { later, waits, ring } = timers();
  const agentOf: LimitWatchOptions["agentOf"] = (picked) => runAgent(at, state.settings, picked);
  // Each turn that goes on, to its end, which the watch does not wait for.
  const turns: Promise<void>[] = [];
  const goes: LimitWatchOptions["goOn"] = async ({ application, atReset }, stands) => {
    if (!(await stands())) return;
    state.went.push(application);
    await state.turn?.(application, () =>
      run(startAtReset(application, atReset.afterRun, "codex")),
    );
  };
  const watch = limitWatch({
    workspace: async (effect) => {
      await state.before?.();
      if (state.broken === 0) return run(effect);
      state.broken -= 1;
      throw new Error("The workspace is busy");
    },
    agentOf,
    signedInSince: async () => state.signedIn,
    tabNow: () => ({
      user: undefined,
      formHeld: false,
      persons: (id) => state.persons.includes(id),
    }),
    goOn: (one, stands) => {
      const turn = goes(one, stands);
      turns.push(turn);
      return turn;
    },
    changed: (application) => state.changed.push(application),
    failed: (error) => state.failures.push(error),
    gone: () => state.gone,
    later,
  });
  const settled = () => Promise.all(turns);
  const made = applications(run, agentOf);
  return { ...made, state, watch, setTime, waits, ring, run, settled, folder: at };
}

type Desk = ReturnType<typeof deskOf>;

async function desk(name: string, body: (at: Desk) => Promise<void>) {
  const at = join(folder, name);
  mkdirSync(at);
  const runtime = ManagedRuntime.make(Layer.merge(storageLayer(at), TestClock.layer()));
  try {
    const setTime = (time: number) => runtime.runPromise(TestClock.setTime(time));
    await setTime(NOON);
    await body(deskOf((effect) => runtime.runPromise(effect), at, setTime));
  } finally {
    await runtime.dispose();
  }
}

/** The wait ended and the application needs the person, whom the page is told of it. */
const leftToPerson = async ({ run, state }: Desk, id: number) => {
  assert.equal(await run(limitWaitOf(id)), undefined);
  assert.equal(await run(statusOf(id)), "needs_you");
  assert.equal(await run(limitLapsed(id)), true, "the page says that it ended by itself");
  assert.ok(state.changed.includes(id));
};

void test("one timer waits for the first reset, and each application goes on once", () =>
  desk("one-timer", async (at) => {
    const second = await at.waiting("Orchard", RESET + HOUR);
    const first = await at.waiting("Kestrel");
    await at.watch.start();
    assert.deepEqual(at.waits(), [3 * HOUR + MARGIN]);
    at.state.turn = async (_id, starts) => {
      await starts();
    };
    await at.setTime(RESET + MARGIN);
    await at.ring();
    await at.settled();
    assert.deepEqual(at.state.went, [first]);
    assert.deepEqual(at.waits(), [HOUR]);
    await at.watch.look();
    assert.deepEqual(at.state.went, [first]);
    await at.setTime(RESET + HOUR + MARGIN);
    await at.ring();
    await at.settled();
    assert.deepEqual(at.state.went, [first, second]);
    assert.deepEqual(at.waits(), []);
    assert.deepEqual(at.state.failures, []);
  }));

void test("a turn that waits for its tab goes on once, however often the watch looks", () =>
  desk("once", async (at) => {
    const id = await at.waiting("Kestrel");
    await at.watch.start();
    const tab = Promise.withResolvers<void>();
    at.state.turn = async (_id, starts) => {
      await tab.promise;
      await starts();
    };
    await at.setTime(RESET + MARGIN);
    await at.ring();
    await at.watch.look();
    await at.watch.look();
    tab.resolve();
    await at.settled();
    await at.watch.look();
    assert.deepEqual(at.state.went, [id]);
  }));

void test("a reset that passed while the app was closed starts nothing, and the person is told", () =>
  desk("closed", async (at) => {
    const passed = await at.waiting("Kestrel");
    const stands = await at.waiting("Orchard", RESET + 2 * HOUR);
    await at.setTime(RESET + HOUR);
    await at.watch.look();
    assert.deepEqual(at.state.changed, [], "nothing happens before the page is up");
    await at.watch.start();
    await leftToPerson(at, passed);
    assert.deepEqual(at.waits(), [HOUR + MARGIN]);
    assert.equal((await at.run(limitWaitOf(stands)))?.dueAt, iso(RESET + 2 * HOUR));
    assert.deepEqual(at.state.went, []);
  }));

void test("a reset that came within the margin before the app opened starts nothing either", () =>
  desk("closed-just-before", async (at) => {
    const id = await at.waiting("Kestrel");
    await at.setTime(RESET + 2000);
    await at.watch.start();
    assert.deepEqual(at.waits(), []);
    await leftToPerson(at, id);
    assert.deepEqual(at.state.went, []);
  }));

void test("a computer that slept past the reset goes on, but not after a day", () =>
  desk("slept", async (at) => {
    const soon = await at.waiting("Kestrel", NOON + 26 * HOUR);
    const late = await at.waiting("Orchard");
    await at.watch.start();
    await at.setTime(NOON + 28 * HOUR);
    await at.watch.look();
    await at.settled();
    assert.deepEqual(at.state.went, [soon]);
    await leftToPerson(at, late);
  }));

void test("calling it off and another agent end the wait, and a snooze moves it", () =>
  desk("called-off", async (at) => {
    const off = await at.link("Kestrel");
    const limit = await at.reaches(off);
    assert.equal(await at.watch.wait(off, limit + 1), false, "the page showed another run");
    assert.equal(await at.watch.wait(off, limit), true);
    assert.deepEqual(at.state.changed, [off, off]);
    const other = await at.waiting("Orchard");
    const snoozed = await at.waiting("Tidewater");
    await at.watch.start();
    await at.watch.callOff(off);
    assert.equal(await at.run(limitYesOf(off)), undefined);
    assert.equal(await at.run(statusOf(off)), "needs_you");
    assert.equal(await at.run(limitLapsed(off)), false, "the person ended it themselves");
    await at.run(chooseAgent(other, { ...CODEX_PICK, ...CLAUDE }));
    await at.run(setSnoozed(snoozed, iso(RESET + HOUR)));
    await at.watch.look();
    await leftToPerson(at, other);
    assert.deepEqual(at.waits(), [4 * HOUR + MARGIN]);
    await at.setTime(RESET + MARGIN);
    await at.watch.look();
    assert.deepEqual(at.state.went, []);
  }));

void test("a snooze that ends early goes on at once when its reset passed meanwhile", () =>
  desk("woken", async (at) => {
    const id = await at.waiting("Kestrel");
    await at.watch.start();
    await at.run(setSnoozed(id, iso(RESET + 2 * HOUR)));
    await at.watch.look();
    await at.setTime(RESET + HOUR);
    await at.watch.look();
    assert.deepEqual(at.state.went, []);
    await at.run(setSnoozed(id, null));
    await at.watch.look();
    await at.settled();
    assert.deepEqual(at.state.went, [id]);
  }));

void test("a sign-in ends each yes for that account, and nothing starts on the new one", () =>
  desk("signed-in", async (at) => {
    const id = await at.waiting("Kestrel");
    await at.watch.start();
    await at.watch.signInChanged(({ account }) => account === "work");
    assert.notEqual(await at.run(limitWaitOf(id)), undefined);
    await at.watch.signInChanged(({ account }) => account === null);
    await leftToPerson(at, id);
    const outside = await at.waiting("Orchard");
    at.state.signedIn = true;
    await at.setTime(RESET + MARGIN);
    await at.watch.look();
    await leftToPerson(at, outside);
    assert.deepEqual(at.state.went, []);
  }));

void test("a sign-in ends the yes of the others when an application is deleted meanwhile", () =>
  desk("signed-in-deleted", async (at) => {
    const gone = await at.waiting("Kestrel");
    const id = await at.waiting("Orchard");
    await at.watch.start();
    let asked = 0;
    at.state.before = async () => {
      asked += 1;
      // The first thing asked is the list of those that wait.
      if (asked === 2) await at.run(deleteApplication(at.folder, gone, join(at.folder, "aside")));
    };
    await at.watch.signInChanged(() => true);
    at.state.before = undefined;
    assert.ok(asked > 2);
    await leftToPerson(at, id);
    assert.deepEqual(at.state.failures, []);
  }));

void test("another default agent in Settings ends the wait of an application that follows it", () =>
  desk("settings", async (at) => {
    const id = await at.waiting("Kestrel");
    await at.watch.start();
    at.state.settings = { ...SETTINGS, codexModel: "gpt-6" };
    await at.watch.look();
    assert.equal(at.waits().length, 1, "another model of the account waits for the same reset");
    at.state.settings = { ...SETTINGS, ...CLAUDE };
    await at.watch.look();
    await leftToPerson(at, id);
  }));

void test("nothing waits for the limit of an agent the person left", () =>
  desk("left-agent", async (at) => {
    const id = await at.link("Kestrel");
    const limit = await at.reaches(id);
    await at.run(chooseAgent(id, { ...CODEX_PICK, ...CLAUDE }));
    assert.equal(await at.watch.wait(id, limit), false);
    assert.equal(await at.run(limitWaitOf(id)), undefined);
  }));

void test("a fill whose page the person has cannot wait, as its turn could not start", () =>
  desk("persons-before", async (at) => {
    const id = await approvedFill(at.run, at.folder, [ORCHARD]);
    const limit = await at.reaches(id);
    at.state.persons = [id];
    assert.equal(await at.watch.wait(id, limit), false);
    at.state.persons = [];
    assert.equal(await at.watch.wait(id, limit), true);
  }));

/** An application whose fill is due and waits for the reset. */
async function waitingFill(at: Desk) {
  const id = await approvedFill(at.run, at.folder, [ORCHARD]);
  assert.equal(await at.run(waitForReset(id, await at.reaches(id))), true);
  await at.watch.start();
  return id;
}

void test("a fill takes no page the person has at the reset", () =>
  desk("persons-tab", async (at) => {
    const id = await waitingFill(at);
    at.state.persons = [id];
    await at.setTime(RESET + MARGIN);
    await at.ring();
    assert.deepEqual(at.state.went, []);
    await leftToPerson(at, id);
  }));

void test("nothing goes on at the reset once another application for the same job was sent", () =>
  desk("fork-sent", async (at) => {
    const id = await waitingFill(at);
    const made = await at.run(forkApplication(at.folder, id));
    await at.watch.look();
    assert.notEqual(await at.run(limitWaitOf(id)), undefined, "a fork alone ends no wait");
    assert.equal(await at.run(limitYesOf(made)), undefined, "a fork has no yes of its own");
    await at.run(moveApplication(made, "applied"));
    await at.setTime(RESET + MARGIN);
    await at.ring();
    assert.deepEqual(at.state.went, []);
    await leftToPerson(at, id);
  }));

void test("a press in its page ends the wait of a fill, and leaves the wait of a job alone", () =>
  desk("pressed", async (at) => {
    const job = await at.waiting("Kestrel");
    const fill = await waitingFill(at);
    await at.watch.used(job);
    await at.watch.used(fill);
    await leftToPerson(at, fill);
    assert.notEqual(await at.run(limitWaitOf(job)), undefined);
  }));

void test("a turn that never began leaves the application to the person", () =>
  desk("never-began", async (at) => {
    const id = await at.waiting("Kestrel");
    await at.watch.start();
    await at.setTime(RESET + MARGIN);
    await at.ring();
    await at.settled();
    await at.watch.look();
    assert.deepEqual(at.state.went, [id]);
    await leftToPerson(at, id);
  }));

void test("a workspace that is busy for a moment tells nothing, however many changes come then", () =>
  desk("busy", async (at) => {
    await at.waiting("Kestrel");
    at.state.broken = 4;
    await at.watch.start();
    await Promise.all([at.watch.look(), at.watch.look()]);
    assert.deepEqual(at.state.failures, []);
    assert.deepEqual(at.waits(), [5000], "the changes neither double the wait nor put it off");
    await at.ring();
    assert.equal(at.state.failures.length, 1, "it still failed after the wait");
    await at.watch.look();
    assert.deepEqual(at.waits(), [3 * HOUR + MARGIN], "a look after a change can succeed");
  }));

void test("a change that comes just as the timer runs out is no second failure", () =>
  desk("busy-at-reset", async (at) => {
    const id = await at.waiting("Kestrel");
    await at.watch.start();
    await at.setTime(RESET + MARGIN);
    at.state.broken = 2;
    await Promise.all([at.watch.look(), at.ring()]);
    assert.deepEqual(at.state.failures, []);
    assert.deepEqual(at.waits(), [5000]);
    await at.ring();
    await at.settled();
    assert.deepEqual(at.state.went, [id]);
  }));

void test("looks that fail go on, further and further apart, and the person is told once", () =>
  desk("fails", async (at) => {
    const id = await at.waiting("Kestrel");
    at.state.broken = 9;
    await at.watch.start();
    assert.deepEqual(at.state.failures, []);
    const pauses = [...at.waits()];
    while (at.state.broken > 0) {
      await at.ring();
      pauses.push(...at.waits());
    }
    const seconds = pauses.map((ms) => ms / 1000);
    assert.deepEqual(seconds, [5, 10, 20, 40, 80, 160, 320, 600, 600]);
    assert.equal(at.state.failures.length, 1);
    await at.ring();
    assert.deepEqual(at.waits(), [3 * HOUR + MARGIN]);
    at.state.gone = true;
    await at.setTime(RESET + MARGIN);
    await at.ring();
    assert.deepEqual(at.state.went, [], "nothing goes on once the app closes");
    assert.notEqual(await at.run(limitWaitOf(id)), undefined);
  }));
