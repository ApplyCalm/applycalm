// The line of applications that wait for the one the agent works on (T3_FEATURES §2): who waits,
// what starts the next one, and what a restart leaves to the person. The turns are stand-ins that
// keep a run as a real one does. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { endRun, startRun } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type JobLine, jobLine, type LineOptions } from "../../src/main/job-line.ts";
import type { Asks } from "../../src/main/job-next.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { inWorkspace } from "./job-run-setup.ts";

const LIMIT = { timeout: 20_000 };

const job = (workspace: Workspace, name: string) =>
  workspace(
    addApplication({
      company: name,
      roleTitle: "Map designer",
      location: null,
      sourceUrl: `https://${name.toLowerCase()}.example/jobs/1`,
      status: "in_progress",
    }),
  );

interface Turn {
  readonly application: number;
  readonly end: () => void;
}

/** The line of one start of the app, whose turns work until the test ends them. */
function lineOf(workspace: Workspace, change: Partial<LineOptions> = {}) {
  const started: Turn[] = [];
  const failures: unknown[] = [];
  const full = new Set<number>();
  const quitting = { now: false };
  const turn = async (application: number) => {
    const run = await workspace(startRun(application, "codex"));
    const over = Promise.withResolvers<void>();
    started.push({ application, end: over.resolve });
    await over.promise;
    await workspace(endRun(run, "ended"));
  };
  const line = jobLine({
    workspace,
    kept: { room: (application) => !full.has(application) },
    changed: () => undefined,
    failed: (error) => failures.push(error),
    quitting,
    start: ({ application }) => turn(application),
    ...change,
  });
  const ask = (application: number, asks: Asks = {}) =>
    line.up(application, asks, () => turn(application));
  /** Waits until `count` turns started, and answers with the last of them. */
  const nth = async (count: number, signal: AbortSignal): Promise<Turn> => {
    const last = started[count - 1];
    if (last !== undefined) return last;
    signal.throwIfAborted();
    await setImmediate();
    return nth(count, signal);
  };
  return { line, started, failures, full, quitting, ask, nth };
}

const order = async (line: JobLine) =>
  (await line.view()).entries.map(({ application }) => Number(application));

/** Three applications of made-up companies. */
const three = async (workspace: Workspace) =>
  [
    await job(workspace, "Kestrel"),
    await job(workspace, "Orchard"),
    await job(workspace, "Tidewater"),
  ] as const;

void test("one application works at a time, and the next starts once it is over", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    const working = ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    assert.equal(started.length, 1);
    assert.deepEqual(await line.view(), {
      running: String(first),
      entries: [second, third].map((id) => ({ application: String(id), why: "turn", room: true })),
    });
    assert.equal(line.full(second), true);
    // Another request of the one at work is its own to take up.
    assert.equal(line.full(first), false);
    started[0]?.end();
    await working;
    assert.equal((await nth(2, t.signal)).application, second);
    assert.deepEqual(await order(line), [third]);
    started[1]?.end();
    assert.equal((await nth(3, t.signal)).application, third);
    started[2]?.end();
  }),
);

void test("an answer joins the front, and the person moves and removes entries", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const answered = await job(workspace, "Lantern");
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    await ask(answered, { front: true });
    assert.deepEqual(await order(line), [answered, second, third]);
    await line.move(third, answered);
    assert.deepEqual(await order(line), [third, answered, second]);
    await line.move(third, null);
    await line.remove(answered);
    assert.deepEqual(await order(line), [second, third]);
    // Its turn is still due, and nothing else would say so.
    assert.equal(await line.placeOf(answered), "out");
    assert.equal(await line.placeOf(second), "waits");
    assert.equal(await workspace(statusOf(answered)), "needs_you");
    assert.equal(line.waits(answered), false);
    started[0]?.end();
    assert.equal((await nth(2, t.signal)).application, second);
    started[1]?.end();
    (await nth(3, t.signal)).end();
  }),
);

void test("the person starts an entry ahead of the one at work", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    assert.equal(await line.startNow(third), true);
    assert.equal((await nth(2, t.signal)).application, third);
    assert.deepEqual(await order(line), [second]);
    // The one it took over from ends, and the next still waits for the one that started.
    started[0]?.end();
    assert.equal(await line.startNow(first), false);
    assert.equal(started.length, 2);
    started[1]?.end();
    const last = await nth(3, t.signal);
    assert.equal(last.application, second);
    last.end();
  }),
);

void test("an entry with no tab free for its form waits until one is", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, full, ask, nth } = lineOf(workspace);
    full.add(first);
    await ask(first);
    const waiting = { application: String(first), why: "forms", room: false };
    assert.deepEqual(await line.view(), { running: null, entries: [waiting] });
    assert.equal(await line.startNow(first), false);
    // One whose own form is kept already needs no other tab, so it goes on.
    const own = ask(second);
    await nth(1, t.signal);
    started[0]?.end();
    await own;
    await line.next();
    assert.equal(started.length, 1);
    full.delete(first);
    await line.next();
    const last = await nth(2, t.signal);
    assert.equal(last.application, first);
    last.end();
  }),
);

void test("after a restart the line waits for the person, and new requests do not", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const before = lineOf(workspace);
    void before.ask(first);
    await before.nth(1, t.signal);
    await before.ask(second);
    // The app closes with the first at work and the second in the line.
    before.quitting.now = true;
    before.started[0]?.end();
    const { line, started, ask, nth } = lineOf(workspace);
    await line.next();
    const [entry] = (await line.view()).entries;
    assert.deepEqual(entry, { application: String(second), why: "restart", room: true });
    assert.equal(line.waits(second), false);
    const own = ask(third);
    assert.equal((await nth(1, t.signal)).application, third);
    started[0]?.end();
    await own;
    await line.next();
    assert.equal(started.length, 1);
    await line.goOn();
    const last = await nth(2, t.signal);
    assert.equal(last.application, second);
    last.end();
  }),
);

void test("a page the person used after Hand back is theirs, and its entry leaves", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second, { front: true, handedBack: true });
    await ask(third);
    // A first turn that waits opens its own page, so a press in the tab before it takes nothing.
    await line.used(third);
    await line.used(second);
    assert.deepEqual(await order(line), [third]);
    // The bar offers Hand back again, so nothing else has to say that its turn is due.
    assert.equal(await line.placeOf(second), undefined);
    started[0]?.end();
    (await nth(2, t.signal)).end();
  }),
);

/** `workspace`, which runs what `then` holds, once, right after the line is read. */
const pressing =
  (workspace: Workspace, then: { press?: (() => void) | undefined }): Workspace =>
  async (effect) => {
    const read = await workspace(effect);
    if (Object.is(effect, waitingLine)) {
      const { press } = then;
      then.press = undefined;
      press?.();
    }
    return read;
  };

void test("a press in the page while its entry is about to start keeps the page", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const then: { press?: (() => void) | undefined } = {};
    const { line, started, ask, nth } = lineOf(workspace, { workspace: pressing(workspace, then) });
    void ask(first);
    await nth(1, t.signal);
    await ask(second, { handedBack: true });
    await ask(third);
    then.press = () => void line.used(second);
    started[0]?.end();
    const next = await nth(2, t.signal);
    assert.equal(next.application, third);
    assert.deepEqual(await order(line), []);
    next.end();
  }),
);

void test("a press in the page right after Start now keeps the page", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const then: { press?: (() => void) | undefined } = {};
    const { line, started, ask, nth } = lineOf(workspace, { workspace: pressing(workspace, then) });
    void ask(first);
    await nth(1, t.signal);
    await ask(second, { handedBack: true });
    let left: Promise<void> | undefined;
    then.press = () => {
      left = line.used(second);
    };
    // A tab was free for it, so the page shows no word of a full app.
    assert.equal(await line.startNow(second), true);
    await left;
    assert.deepEqual(await order(line), []);
    assert.equal(started.length, 1);
    started[0]?.end();
  }),
);

void test("a press in the page while Hand back joins the line takes the page back", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    const joining = ask(second, { handedBack: true });
    void line.used(second);
    await joining;
    assert.deepEqual(await order(line), []);
    started[0]?.end();
  }),
);

void test("a turn that begins hears of a press in its page before it has the tab", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const heard: [number, boolean][] = [];
    const { line, started, ask, nth } = lineOf(workspace, {
      start: async ({ application }, _asks, unused) => {
        void line.used(application);
        heard.push([application, unused()]);
      },
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second, { handedBack: true });
    // A first turn takes no page of the person's, so a press takes nothing from it.
    await ask(third);
    started[0]?.end();
    while (heard.length < 2) {
      t.signal.throwIfAborted();
      await setImmediate();
    }
    assert.deepEqual(heard, [
      [second, false],
      [third, true],
    ]);
  }),
);

void test("an entry whose start began no run leaves the line, and a failure is told", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const asked: number[] = [];
    const { line, failures, ask, nth, started } = lineOf(workspace, {
      start: async ({ application }) => {
        asked.push(application);
        if (application === second) throw new Error("No agent");
      },
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    started[0]?.end();
    while (asked.length < 2 || line.waits(third)) {
      t.signal.throwIfAborted();
      await setImmediate();
    }
    assert.deepEqual(asked, [second, third]);
    assert.deepEqual(await order(line), []);
    assert.equal(await line.placeOf(second), "out");
    assert.match(String(failures[0]), /No agent/);
  }),
);

void test("an application the person settles leaves the line, and waits for nothing", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    assert.equal(line.waits(second), true);
    await workspace(setSettled(second, true));
    // An undo brings it back with its turn still due, so its page offers Continue.
    assert.equal(await line.placeOf(second), "out");
    assert.equal(line.waits(second), false);
    started[0]?.end();
  }),
);

void test("a request that no longer stands joins nothing", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second, { stands: () => false });
    assert.deepEqual(await order(line), []);
    assert.equal(line.waits(second), false);
    started[0]?.end();
  }),
);
