// The jobs a phone chose, at the reset of their usage limit once the person allows that phone no
// more (ARCHITECTURE §8): the chosen jobs and the watch of the limits together, on a real workspace
// and the tests' own clock. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { addLook, beginRead, keepRead, lookOf } from "@applycalm/core/job-looks";
import { addedByYes } from "@applycalm/core/job-yes";
import { limitLapsed } from "@applycalm/core/limit-waits";
import { limitYesOf } from "@applycalm/core/limit-yes";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { addedTo } from "@applycalm/core/searches";
import { storageLayer } from "@applycalm/core/storage";
import { joinLine, waitingLine } from "@applycalm/core/waiting-line";
import { Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { phoneAsker } from "../../src/main/asker.ts";
import { startsChosen } from "../../src/main/find-chosen.ts";
import { limitWatch, type LimitWatchOptions } from "../../src/main/limit-watch.ts";
import { agentUsed, runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { tempFolder } from "../temp-folder.ts";
import { timers } from "./timers.ts";

const HOUR = 60 * 60 * 1000;
const NOON = Date.UTC(2026, 11, 3, 12);
const RESET = NOON + 3 * HOUR;
const SETTINGS: Settings = { language: "en", appearance: "system" };
const AGENT = runAgent("", SETTINGS, undefined);
const JOB = {
  title: "Map Editor",
  company: "Kestrel Maps",
  place: "",
  pay: "",
  words: "Map Editor",
  wishes: {},
  facts: [],
};
const ADDRESSES = [1, 2].map((job) => `https://jobs.example.com/job/${String(job)}`);

/** A search with two jobs, and the yes to both that a phone or the computer sends. */
async function listed(run: Workspace) {
  const search = await run(addLook("Map jobs", []));
  const page = { address: "https://jobs.example.com/list", title: "Map jobs", profile: "work" };
  await run(beginRead(search, page));
  const jobs = ADDRESSES.map((address) => ({ ...JOB, address }));
  const read = { jobs, questions: [], total: null, unlinked: 0, onPage: 2, leftOnPage: 0 };
  await run(keepRead(search, read));
  const blank = { language: "en", title: "", summary: "", entryIds: [], template: "clean-classic" };
  const cv = String(await run(addCv({ ...blank, name: "Maps", template: "clean-classic" })));
  const rows = (await run(lookOf(search))).jobs.map(({ id }) => ({ job: String(id), cv }));
  const to = { provider: "codex", model: null } as const;
  return { search: String(search), jobs: rows, adjust: false, goOn: true, to };
}

/** Nothing goes on by itself, and the page says so beside its button. */
async function leftToPerson(run: Workspace, application: number) {
  assert.equal(await run(limitYesOf(application)), undefined);
  assert.deepEqual(await run(waitingLine), []);
  assert.equal(await run(statusOf(application)), "needs_you");
  assert.equal(await run(limitLapsed(application)), true);
}

/** The app with a phone that is allowed until a test says no more. */
async function desk(body: (at: Awaited<ReturnType<typeof deskOn>>) => Promise<void>) {
  const layer = Layer.merge(storageLayer(tempFolder("limit-phones")), TestClock.layer());
  const runtime = ManagedRuntime.make(layer);
  try {
    const setTime = (time: number) => runtime.runPromise(TestClock.setTime(time));
    await setTime(NOON);
    await body(await deskOn((effect) => runtime.runPromise(effect), setTime));
  } finally {
    await runtime.dispose();
  }
}

/** What the starts of the app share: the phone, and what went on. */
interface Shared {
  allowed: boolean;
  readonly went: number[];
  readonly failures: unknown[];
  readonly began: number[];
}

/** One start of the app, which knows of no phone from before. */
function opened(run: Workspace, state: Shared) {
  const { later, ring: runsOut } = timers();
  // Each turn that goes on, to its end, which the watch does not wait for.
  const turns: Promise<void>[] = [];
  const goes: LimitWatchOptions["goOn"] = async ({ application }, stands) => {
    if (await stands()) state.went.push(application);
  };
  const watch = limitWatch({
    workspace: run,
    yesPhones: new Map(),
    agentOf: () => AGENT,
    signedInSince: async () => false,
    tabNow: () => ({ user: undefined, formHeld: false, persons: () => false }),
    goOn: (one, stands) => {
      const turn = goes(one, stands);
      turns.push(turn);
      return turn;
    },
    changed: () => undefined,
    failed: (error) => state.failures.push(error),
    gone: () => false,
    later,
  });
  const ring = async () => {
    await runsOut();
    await Promise.all(turns);
  };
  const chosen = startsChosen({
    workspace: run,
    settings: () => SETTINGS,
    agentOf: () => AGENT,
    goOnAt: watch.wait,
    changed: (application) => state.began.push(application),
    failed: (error) => state.failures.push(error),
    start: async (address, { roleTitle = null, search = null, yes }) => {
      assert.ok(yes);
      const job = { company: null, roleTitle, location: null, sourceUrl: address } as const;
      const adds = addApplication({ ...job, status: "in_progress" });
      return { kind: "started", application: await run(addedByYes(yes, addedTo(search, adds))) };
    },
  });
  return { watch, ring, chosen };
}

async function deskOn(run: Workspace, setTime: (time: number) => Promise<void>) {
  const state: Shared = { allowed: true, went: [], failures: [], began: [] };
  const { watch, ring, chosen } = opened(run, state);
  /** Ends a run of `application` at the limit, which the app then hears of. */
  const limited = async (application: number) => {
    const turn = await run(startRun(application, "codex"));
    await run(addRunEvent(turn, agentUsed(AGENT)));
    const resetsAt = new Date(RESET).toISOString();
    await run(endRun(turn, "failed", { kind: "ended", reason: "usageLimit", resetsAt }));
    await chosen.jobChanged(application);
    return turn;
  };
  await chosen.start(
    await listed(run),
    phoneAsker(() => state.allowed, 4),
  );
  const [first = 0, second = 0] = state.began;
  return {
    run,
    state,
    watch,
    setTime,
    ring,
    limited,
    first,
    second,
    restarted: () => opened(run, state),
  };
}

void test("a job a phone started goes on at the reset while the phone is allowed", () =>
  desk(async ({ state, watch, setTime, ring, limited, first }) => {
    await limited(first);
    await watch.start();
    await watch.phonesChanged();
    await setTime(RESET + 5000);
    await ring();
    assert.deepEqual(state.went, [first]);
  }));

void test("removing the phone ends the waits of its yes, and leaves one pressed at the computer", () =>
  desk(async ({ run, state, watch, setTime, ring, limited, first, second }) => {
    await limited(first);
    const turn = await limited(second);
    await watch.start();
    // They call the second one off at the computer, and then ask for it there.
    await watch.callOff(second);
    assert.equal(await watch.wait(second, turn), true);
    state.allowed = false;
    await watch.phonesChanged();
    await leftToPerson(run, first);
    assert.notEqual(await run(limitYesOf(second)), undefined);
    await setTime(RESET + 5000);
    await ring();
    assert.deepEqual(state.went, [second]);
    assert.deepEqual(state.failures, []);
  }));

void test("a phone's yes that comes after a press at the computer leaves the wait the computer's", () =>
  desk(async ({ run, state, watch, limited, first }) => {
    const turn = await limited(first);
    assert.equal(await watch.wait(first, turn), true);
    assert.equal(await watch.wait(first, turn, () => state.allowed), true);
    state.allowed = false;
    await watch.phonesChanged();
    assert.notEqual(await run(limitYesOf(first)), undefined);
  }));

void test("one that waits in the line by the yes of a removed phone leaves it", () =>
  desk(async ({ run, state, watch, limited, first }) => {
    const turn = await limited(first);
    await run(joinLine(first, { limit: turn }));
    assert.equal((await run(waitingLine)).length, 1);
    state.allowed = false;
    await watch.phonesChanged();
    await leftToPerson(run, first);
  }));

void test("the phone is asked for once more as the turn starts", () =>
  desk(async ({ run, state, watch, setTime, ring, limited, first }) => {
    await limited(first);
    await watch.start();
    await setTime(RESET + 5000);
    // Nothing told the watch of it yet.
    state.allowed = false;
    await ring();
    assert.deepEqual(state.went, []);
    await leftToPerson(run, first);
  }));

void test("a restart brings back no yes of a phone that was removed before the limit", () =>
  desk(async ({ run, state, limited, first, restarted }) => {
    // The person removes the phone while the agent works, and the run then ends at the limit.
    state.allowed = false;
    await limited(first);
    const { chosen } = restarted();
    await chosen.resume();
    assert.equal(await run(limitYesOf(first)), undefined);
    assert.deepEqual(state.failures, []);
  }));
