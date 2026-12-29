// A real workspace with the watch of usage limits, on the tests' own clock, with the one timer held
// by the test. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { limitLapsed, limitWaitOf, waitForReset } from "@applycalm/core/limit-waits";
import { startAtReset } from "@applycalm/core/limit-yes";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { limitWatch, type LimitWatchOptions } from "../../src/main/limit-watch.ts";
import { agentUsed, runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { testFolder } from "./folder.ts";
import { timers } from "./timers.ts";

const folder = testFolder("limit-watch");
export const HOUR = 60 * 60 * 1000;
export const NOON = Date.UTC(2026, 11, 3, 12);
export const RESET = NOON + 3 * HOUR;
/** How long after the reset the watch goes on. */
export const MARGIN = 5000;
export const iso = (time: number) => new Date(time).toISOString();

export const SETTINGS: Settings = { language: "en", appearance: "light" };
export const CLAUDE = { cliModel: "claude/opus" };
export const CODEX_PICK = { account: null, model: null, effort: null, serviceTier: null };

const freshState = () => ({
  settings: SETTINGS,
  went: [] as number[],
  changed: [] as number[],
  failures: [] as unknown[],
  persons: [] as readonly number[],
  gone: false,
  broken: 0,
  /** What the workspace answers one call with that then fails, as a link it could not read. */
  loses: undefined as unknown,
  /** Hears that something failed. */
  heard: undefined as (() => void) | undefined,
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
      if (state.broken === 0) {
        const read = await run(effect);
        if (state.loses === undefined || read !== state.loses) return read;
        state.loses = undefined;
        throw new Error("The link could not be read");
      }
      state.broken -= 1;
      throw new Error("The workspace is busy");
    },
    yesPhones: new Map(),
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
    failed: (error) => {
      state.failures.push(error);
      state.heard?.();
    },
    gone: () => state.gone,
    later,
  });
  const settled = () => Promise.all(turns);
  const made = applications(run, agentOf);
  return { ...made, state, watch, setTime, waits, ring, run, settled, folder: at };
}

export type Desk = ReturnType<typeof deskOf>;

export async function desk(name: string, body: (at: Desk) => Promise<void>) {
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
export const leftToPerson = async ({ run, state }: Desk, id: number) => {
  assert.equal(await run(limitWaitOf(id)), undefined);
  assert.equal(await run(statusOf(id)), "needs_you");
  assert.equal(await run(limitLapsed(id)), true, "the page says that it ended by itself");
  assert.ok(state.changed.includes(id));
};
