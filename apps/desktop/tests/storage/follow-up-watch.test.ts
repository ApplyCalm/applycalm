// When the app tells of follow-up reminders, on a real workspace and the tests' own clock, with the
// one timer and the notifications held by the test.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { chooseFollowUp, planFollowUp } from "@applycalm/core/agent-plans";
import { addApplication } from "@applycalm/core/applications";
import { listFollowUps, setFollowUp } from "@applycalm/core/follow-ups";
import { startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import { Effect, Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { followUpWatch, LONGEST_WAIT_MS, movesReminded } from "../../src/main/follow-up-watch.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { testFolder } from "./folder.ts";

const folder = testFolder("follow-up-watch");
const HOUR = 60 * 60 * 1000;
/** A moment of December 2026 on this computer's own clock. */
const december = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();

interface Drawn {
  readonly about: readonly number[];
  readonly sound: boolean;
  readonly press: () => void;
  readonly failed: () => void;
}

const freshState = () => ({
  settings: { language: "en", appearance: "system" } as Settings,
  drawn: [] as Drawn[],
  closed: [] as (readonly number[])[],
  beeps: 0,
  opened: [] as (number | undefined)[],
  due: [] as number[],
  failures: [] as unknown[],
  broken: 0,
  /** Whether the system fails to show a notification at once. */
  refused: false,
  gone: false,
});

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
    /** The one timer runs out. */
    ring: async () => {
      const [entry, ...others] = held.entries();
      assert.ok(entry !== undefined && others.length === 0, "one timer at a time");
      held.delete(entry[0]);
      await entry[1].run();
    },
  };
}

/** An application the person sent, made up (AGENTS.md, rule 8), with its reminder's day. */
const sentOn = (run: Workspace) => async (dueOn: string) => {
  const id = await run(
    addApplication({
      company: "Orchard Lane",
      roleTitle: "Planner",
      location: null,
      sourceUrl: `https://orchard-lane.example/jobs/${dueOn}`,
      status: "in_progress",
    }),
  );
  await run(moveApplication(id, "applied", dueOn));
  return id;
};

function deskOf(run: Workspace, setTime: (at: number) => Promise<void>) {
  const state = freshState();
  const { later, waits, ring } = timers();
  const watch = followUpWatch({
    workspace: async (effect) => {
      if (state.broken === 0) return run(effect);
      state.broken -= 1;
      throw new Error("The workspace is busy");
    },
    settings: () => state.settings,
    banner: (about, sound, press, failed) => {
      state.drawn.push({ about, sound, press, failed });
      if (state.refused) failed();
      return { close: () => state.closed.push(about) };
    },
    beep: () => {
      state.beeps += 1;
    },
    open: (application) => state.opened.push(application),
    due: (application) => state.due.push(application),
    failed: (error) => state.failures.push(error),
    gone: () => state.gone,
    later,
  });
  const said = () => state.drawn.map(({ about }) => about);
  return { state, watch, setTime, waits, ring, sent: sentOn(run), run, said };
}

async function desk(name: string, body: (at: ReturnType<typeof deskOf>) => Promise<void>) {
  const at = join(folder, name);
  mkdirSync(at);
  const runtime = ManagedRuntime.make(Layer.merge(storageLayer(at), TestClock.layer()));
  try {
    await runtime.runPromise(TestClock.setTime(december(23, 9)));
    await body(
      deskOf(
        (effect) => runtime.runPromise(effect),
        (time) => runtime.runPromise(TestClock.setTime(time)),
      ),
    );
  } finally {
    await runtime.dispose();
  }
}

void test("one timer waits for the first day, tells of it once and waits for the next", () =>
  desk("one-timer", async (at) => {
    const second = await at.sent("2026-12-28");
    const first = await at.sent("2026-12-25");
    await at.watch.start();
    assert.deepEqual(at.waits(), [48 * HOUR]);
    await at.setTime(december(25, 9));
    await at.ring();
    assert.deepEqual(at.said(), [[first]]);
    assert.deepEqual(at.state.due, [first]);
    assert.deepEqual(at.waits(), [72 * HOUR]);
    await at.watch.look();
    assert.deepEqual(at.said(), [[first]]);
    await at.setTime(december(28, 9));
    await at.ring();
    assert.deepEqual(at.said(), [[first], [second]]);
    assert.deepEqual(at.state.due, [first, second]);
    assert.deepEqual(at.waits(), []);
  }));

void test("what came due while the app was closed is told of once at the start, together", () =>
  desk("summary", async (at) => {
    const ids = [await at.sent("2026-12-20"), await at.sent("2026-12-22")];
    await at.sent("2026-12-24");
    await at.watch.look();
    assert.deepEqual(at.said(), [], "nothing is told before the page is up");
    await at.watch.start();
    assert.deepEqual(at.said(), [ids]);
    at.state.drawn[0]?.press();
    assert.deepEqual(at.state.opened, [undefined], "several open the list");
    assert.deepEqual(at.state.closed, [ids]);
    assert.deepEqual(at.state.due, [], "the page read them as it opened");
  }));

void test("a press on one reminder opens its application", () =>
  desk("press", async (at) => {
    const id = await at.sent("2026-12-22");
    await at.watch.start();
    at.state.drawn[0]?.press();
    assert.deepEqual(at.state.opened, [id]);
  }));

void test("a new day moves the timer, and a finished reminder leaves none and closes its notification", () =>
  desk("change", async (at) => {
    const id = await at.sent("2026-12-24");
    await at.watch.start();
    assert.deepEqual(at.waits(), [24 * HOUR]);
    await at.run(setFollowUp(id, "2026-12-26"));
    await at.watch.look();
    assert.deepEqual(at.waits(), [72 * HOUR]);
    await at.setTime(december(26, 10));
    await at.watch.look();
    assert.deepEqual(at.said(), [[id]], "as after the computer slept through the morning");
    await at.run(moveApplication(id, "interview"));
    await at.watch.look();
    assert.deepEqual(at.state.closed, [[id]]);
    assert.deepEqual(at.waits(), []);
  }));

void test("the usual days, chosen as the form is sent, come before its reminder or are refused", () =>
  desk("as-it-moves", async ({ run, state }) => {
    const added = { company: "Kestrel Maps", roleTitle: "Map designer", location: null };
    const job = { ...added, sourceUrl: null, status: "in_progress" as const };
    const id = await run(addApplication(job));
    await run(planFollowUp(await run(startRun(id, "codex")), 21));
    // The other call has every chance to run between the two.
    const moves = movesReminded(state.settings, id, (day) =>
      Effect.yieldNow.pipe(
        Effect.repeat({ times: 50 }),
        Effect.andThen(moveApplication(id, "applied", day)),
      ),
    );
    const [, chosen] = await Promise.allSettled([run(moves), run(chooseFollowUp(id, true))]);
    assert.equal(chosen.status, "rejected");
    assert.deepEqual(
      (await run(listFollowUps)).map(({ dueOn }) => dueOn),
      ["2027-01-13"],
    );
  }));

void test("a day beyond the longest wait of a timer is waited for in parts", () =>
  desk("far", async (at) => {
    await at.sent("2027-06-01");
    await at.watch.start();
    assert.deepEqual(at.waits(), [LONGEST_WAIT_MS]);
    await at.ring();
    assert.deepEqual(at.said(), []);
    assert.deepEqual(at.waits(), [LONGEST_WAIT_MS]);
  }));

const QUIET = [
  ["reminders off", { followUpAfterDays: 0 }],
  ["notifications off", { notices: "off" }],
] as const;
for (const [name, off] of QUIET)
  void test(`with ${name}, the page hears of the day and nothing else tells of it`, () =>
    desk(name.replaceAll(" ", "-"), async (at) => {
      at.state.settings = { ...at.state.settings, ...off };
      const id = await at.sent("2026-12-24");
      await at.watch.start();
      await at.setTime(december(24, 9));
      await at.ring();
      assert.deepEqual(at.state.due, [id]);
      assert.deepEqual([at.said(), at.state.beeps], [[], 0]);
      assert.equal((await at.run(listFollowUps)).length, 1);
      at.state.settings = { language: "en", appearance: "system" };
      await at.watch.look();
      assert.deepEqual(at.said(), [[id]], "it is told of once they are on again");
    }));

void test("a sound alone beeps, and both draws with a sound", () =>
  desk("sounds", async (at) => {
    at.state.settings = { ...at.state.settings, notices: "sound" };
    await at.sent("2026-12-20");
    await at.watch.start();
    assert.deepEqual([at.said(), at.state.beeps], [[], 1]);
    at.state.settings = { ...at.state.settings, notices: "both" };
    await at.sent("2026-12-21");
    await at.watch.look();
    assert.deepEqual(
      at.state.drawn.map(({ sound }) => sound),
      [true],
    );
  }));

void test("a failed look runs again in a moment, and is reported when it fails again", () =>
  desk("broken", async (at) => {
    const id = await at.sent("2026-12-20");
    at.state.broken = 1;
    await at.watch.start();
    assert.deepEqual([at.said(), at.state.failures], [[], []]);
    await at.ring();
    assert.deepEqual(at.said(), [[id]]);
    at.state.broken = 2;
    await at.watch.look();
    await at.ring();
    assert.equal(at.state.failures.length, 1);
    assert.deepEqual(at.waits(), []);
    await at.sent("2026-12-24");
    await at.watch.look();
    assert.deepEqual(at.waits(), [24 * HOUR], "the next change sets the timer again");
  }));

void test("a notification the system failed to show is told of with the next one due", () =>
  desk("not-shown", async (at) => {
    const first = await at.sent("2026-12-20");
    const second = await at.sent("2026-12-24");
    at.state.refused = true;
    await at.watch.start();
    at.state.refused = false;
    await at.watch.look();
    await at.watch.look();
    assert.deepEqual(at.said(), [[first]], "a change alone does not try it again");
    await at.setTime(december(24, 9));
    await at.ring();
    assert.deepEqual(at.said(), [[first], [first, second]]);
    await at.watch.look();
    assert.equal(at.said().length, 2, "one that was shown is told of once");
    assert.deepEqual(at.state.failures, []);
  }));

void test("a notification that failed a moment later is told of at the next start", () =>
  desk("next-start", async (at) => {
    const id = await at.sent("2026-12-20");
    await at.watch.start();
    at.state.drawn[0]?.failed();
    await at.watch.look();
    assert.deepEqual(at.said(), [[id]]);
    const next = deskOf(at.run, at.setTime);
    await next.watch.start();
    assert.deepEqual(next.said(), [[id]]);
  }));

void test("nothing is told once the window is gone, and the next start tells of it", () =>
  desk("gone", async (at) => {
    const id = await at.sent("2026-12-24");
    await at.watch.start();
    await at.setTime(december(24, 9));
    at.state.gone = true;
    await at.ring();
    await at.watch.look();
    assert.deepEqual(at.said(), []);
    const next = deskOf(at.run, at.setTime);
    await next.watch.start();
    assert.deepEqual(next.said(), [[id]]);
  }));
