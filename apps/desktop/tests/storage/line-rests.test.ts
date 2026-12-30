// The line of applications that waits while the AI account of the next one is at its usage limit
// (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { chooseAgent } from "@applycalm/core/agent-choices";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { AFTER_RESET_MS } from "../../src/main/limit-watch.ts";
import { lineRests } from "../../src/main/line-rests.ts";
import { agentUsed, choiceOfShown, runAgent } from "../../src/main/run-agent.ts";
import type { StandIns } from "../../src/main/stand-in.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import { job, LIMIT, lineOf, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { CLAUDE, CODEX, full, inHours, OWN, ran, servicesOf } from "./stand-in-setup.ts";

interface Timer {
  readonly look: () => void;
  readonly ms: number;
}

/** `workspace` as it was `ago` hours before now. */
const before =
  (workspace: Workspace, ago: number): Workspace =>
  (effect) =>
    workspace(
      TestClock.setTime(Date.parse(inHours(-ago))).pipe(
        Effect.andThen(effect),
        Effect.provide(TestClock.layer()),
      ),
    );

/** A run of `application` on `agent` that ended at a limit with no time. */
async function metUntimed(workspace: Workspace, application: number, agent: Agent) {
  const run = await workspace(startRun(application, "codex"));
  await workspace(addRunEvent(run, agentUsed(runAgent("", CODEX, choiceOfShown(agent)))));
  await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit" }));
}

const rest = (at: string) => [{ agent: { ...OWN, accountName: null }, at, told: true }];

/** The line of one start of the app, whose timers run out as the test says. */
function restingLine(workspace: Workspace, more: Partial<StandIns> = {}, settings = CODEX) {
  const timers: Timer[] = [];
  const failures: unknown[] = [];
  const rests = lineRests({
    ...servicesOf(workspace, settings, more),
    failed: (error) => failures.push(error),
    later: (look, ms) => {
      const timer = { look, ms };
      timers.push(timer);
      return () => void timers.splice(timers.indexOf(timer), 1);
    },
  });
  const made = lineOf(workspace, { rests });
  return {
    ...made,
    rests,
    timers,
    failures,
    /** Runs `end` as the turn of `application`, with those of `behind` in the line meanwhile. */
    endsWith: async (application: number, behind: readonly number[], end: () => Promise<void>) => {
      const over = Promise.withResolvers<void>();
      const working = made.line.up(application, {}, async () => {
        await over.promise;
        await end();
      });
      for (const one of behind) await made.ask(one);
      over.resolve();
      await working;
      // The end of the turn asked for the next one, and this waits until that is done.
      await made.line.next();
    },
    /** The one timer that waits runs out. */
    runsOut: () => {
      assert.equal(timers.length, 1);
      timers.pop()?.look();
    },
    /** Until when each entry rests, "unknown" where nobody said and undefined for one that doesn't. */
    says: async () =>
      (await made.line.view()).entries.map(
        ({ rests: limit }) => limit && (limit.told ? limit.at : "unknown"),
      ),
    /** Checks that one timer waits, for `at` and the few seconds after it. */
    waitsFor: (at: string) => {
      assert.equal(timers.length, 1);
      const wait = Date.parse(at) + AFTER_RESET_MS - Date.now();
      assert.ok(Math.abs((timers[0]?.ms ?? 0) - wait) < 2000);
    },
  };
}

void test(
  "the others start no run once the first ended at the limit, until it resets",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second, third] = await three(workspace);
      const app = restingLine(workspace);
      const reset = inHours(3);
      await app.endsWith(first, [second, third], async () => {
        await ran(workspace, first, OWN, reset);
      });
      assert.equal(app.started.length, 0);
      assert.deepEqual(await app.says(), [reset, reset]);
      // The vendor's clock can be a little behind this one.
      app.waitsFor(reset);
      // The hours go by.
      await ran(workspace, first, OWN, inHours(-1));
      app.runsOut();
      assert.equal((await app.nth(1, t.signal)).application, second);
      app.started[0]?.end();
      assert.equal((await app.nth(2, t.signal)).application, third);
      app.started[1]?.end();
    }),
);

void test("a reset that just came is waited for a few seconds more", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const app = restingLine(workspace);
    const reset = new Date(Date.now() - 1).toISOString();
    await app.endsWith(first, [second], async () => {
      await ran(workspace, first, OWN, reset);
    });
    assert.deepEqual([app.started.length, await app.says()], [0, [reset]]);
  }),
);

void test("one on another agent goes first, and Start now starts one at its limit", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    await workspace(chooseAgent(third, choiceOfShown(CLAUDE)));
    await app.endsWith(first, [second, third], async () => {
      await ran(workspace, first, OWN, inHours(3));
    });
    const other = await app.nth(1, t.signal);
    assert.equal(other.application, third);
    other.end();
    await app.line.next();
    assert.equal(app.started.length, 1);
    // The person's own press tries the agent at once.
    assert.equal(await app.line.startNow(second), "started");
    const tried = await app.nth(2, t.signal);
    assert.equal(tried.application, second);
    tried.end();
  }),
);

void test("a limit with no time holds the line until a run on that account works", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    await app.endsWith(first, [second, third], () => metUntimed(workspace, first, OWN));
    assert.equal(app.started.length, 0);
    assert.deepEqual(await app.says(), ["unknown", "unknown"]);
    // Nobody said when it resets, so the first one tries it in an hour.
    app.waitsFor(inHours(1));
    await ran(workspace, first, OWN);
    // The page reads the line again after every change, which starts what can start.
    assert.deepEqual(await app.says(), [undefined, undefined]);
    const next = await app.nth(1, t.signal);
    assert.equal(next.application, second);
    next.end();
    (await app.nth(2, t.signal)).end();
  }),
);

void test(
  "with places free one alone tries a limit with no time, and the rest follow",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second, third] = await three(workspace);
      const app = restingLine(workspace);
      app.places.now = 3;
      await workspace(chooseAgent(third, choiceOfShown(CLAUDE)));
      const last = await job(workspace, "Lantern");
      // The limit was met more than an hour ago, so the account is due a try.
      await metUntimed(before(workspace, 1.1), first, OWN);
      app.places.now = 0;
      for (const one of [first, second, third, last]) await app.ask(one);
      app.places.now = 3;
      await app.line.next();
      await app.nth(2, t.signal);
      // One on another account starts beside the try.
      assert.deepEqual(
        app.started.map(({ application }) => application),
        [first, third],
      );
      const trying = (await app.line.view()).entries.map(({ rests: limit }) => limit?.trying);
      assert.deepEqual(trying, [true, true]);
      // Its end asks for the next, so no timer waits.
      assert.equal(app.timers.length, 0);
      // The stand-in's run says of no agent what it did, so this one does.
      await ran(workspace, first, OWN);
      app.started[0]?.end();
      await app.nth(4, t.signal);
      assert.deepEqual(
        app.started.slice(2).map(({ application }) => application),
        [second, last],
      );
      for (const turn of app.started) turn.end();
    }),
);

void test("a limit with no time holds nothing any more after an hour", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const app = restingLine(workspace);
    await app.endsWith(first, [second], () => metUntimed(before(workspace, 1.1), first, OWN));
    (await app.nth(1, t.signal)).end();
  }),
);

void test("a try with no time ends with the reset told before it", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const app = restingLine(workspace);
    // Told of a reset half an hour ago, and tried a little before that.
    await ran(before(workspace, 0.9), first, OWN, inHours(-0.5));
    await app.endsWith(first, [second], () => metUntimed(before(workspace, 0.6), first, OWN));
    (await app.nth(1, t.signal)).end();
    // One that met a limit after that reset tells of a new one.
    await app.line.next();
    await app.endsWith(first, [second], () => metUntimed(before(workspace, 0.2), first, OWN));
    assert.deepEqual([app.started.length, await app.says()], [1, ["unknown"]]);
  }),
);

void test("another agent at its limit is waited for by its own time", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    const [sooner, later] = [inHours(1), inHours(5)];
    await ran(workspace, third, CLAUDE, sooner);
    await app.endsWith(first, [second], async () => {
      await ran(workspace, first, OWN, later);
    });
    app.waitsFor(later);
    await workspace(chooseAgent(second, choiceOfShown(CLAUDE)));
    // A pick on its page only has the page read the line again.
    assert.deepEqual(await app.says(), [sooner]);
    app.waitsFor(sooner);
  }),
);

void test("a sign-out holds the line until the reset, or a sign-in", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const reset = inHours(3);
    let changed = inHours(1);
    const out = { ...CODEX, signedIn: { codex: changed }, signedOut: ["codex"] };
    const app = restingLine(workspace, { signedInSince: async (_, at) => at < changed }, out);
    await app.endsWith(first, [second], async () => {
      await ran(workspace, first, OWN, reset);
    });
    assert.deepEqual([app.started.length, await app.says()], [0, [reset]]);
    // Codex can be signed in to outside the app, which only the time of its file tells.
    changed = inHours(2);
    await app.line.next();
    (await app.nth(1, t.signal)).end();
  }),
);

void test("the reset of an account signed out of since hides no limit of the next one", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const signedIn = inHours(-0.7);
    const app = restingLine(workspace, { signedInSince: async (_, at) => at < signedIn });
    await ran(before(workspace, 0.9), first, OWN, inHours(30));
    await app.endsWith(first, [second], () => metUntimed(before(workspace, 0.5), first, OWN));
    assert.deepEqual([app.started.length, await app.says()], [0, ["unknown"]]);
  }),
);

void test("a look that fails late never takes the place of a newer wait", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const { rests, timers, failures } = restingLine(workspace);
    const look = Promise.withResolvers<void>();
    rests.wake(rest(inHours(-1)), () => look.promise);
    timers.pop()?.look();
    rests.wake(rest(inHours(2)), async () => undefined);
    look.reject(new Error("The workspace is busy."));
    await setImmediate();
    assert.deepEqual([timers.length, failures.length], [1, 1]);
    assert.ok((timers[0]?.ms ?? 0) > 7_000_000);
  }),
);

void test("a sign-in since a limit with no time lets the line go on", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    let signedIn = false;
    const app = restingLine(workspace, { signedInSince: async () => signedIn });
    await app.endsWith(first, [second], () => metUntimed(workspace, first, OWN));
    assert.deepEqual([app.started.length, await app.says()], [0, ["unknown"]]);
    signedIn = true;
    await app.line.next();
    (await app.nth(1, t.signal)).end();
  }),
);

void test("a limit the agent told of as it worked holds the line too", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const reset = inHours(2);
    const app = restingLine(workspace, { heard: () => full("codex", reset) });
    await app.endsWith(first, [second], async () => undefined);
    assert.deepEqual([app.started.length, await app.says()], [0, [reset]]);
  }),
);

void test("a look at the reset that fails is told once and runs again", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    let broken = false;
    const heard = () => {
      if (broken) throw new Error("The workspace is busy.");
      return [];
    };
    const app = restingLine(workspace, { heard });
    await app.endsWith(first, [second], async () => {
      await ran(workspace, first, OWN, inHours(3));
    });
    await ran(workspace, first, OWN, inHours(-1));
    broken = true;
    const timer = async (): Promise<void> => {
      t.signal.throwIfAborted();
      if (app.timers.length > 0) return;
      await setImmediate();
      return timer();
    };
    app.runsOut();
    await timer();
    app.runsOut();
    await timer();
    assert.equal(app.failures.length, 1);
    broken = false;
    app.runsOut();
    (await app.nth(1, t.signal)).end();
  }),
);
