// The line of applications that wait for the one the agent works on (T3_FEATURES §2): who waits,
// what starts the next one, and what a restart leaves to the person. The turns are stand-ins that
// keep a run as a real one does. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { statusOf } from "@applycalm/core/applications";
import { startRun } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { joinLine, type Waiting, waitingLine } from "@applycalm/core/waiting-line";
import { phoneAsker, Refused } from "../../src/main/asker.ts";
import type { JobLine } from "../../src/main/job-line.ts";
import { reported } from "../../src/main/line-calls.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { job, LIMIT, lineOf, order, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";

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
      running: [String(first)],
      pages: 5,
      entries: [second, third].map((id) => ({
        application: String(id),
        why: "turn",
        room: true,
        first: true,
      })),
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

void test("the person starts an entry ahead of the others, beside the one at work", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const { line, started, places, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    places.now = 2;
    assert.equal(await line.startNow(third), "started");
    assert.equal((await nth(2, t.signal)).application, third);
    assert.deepEqual(await order(line), [second]);
    assert.deepEqual((await line.view()).running, [first, third].map(String));
    // One at work is in no line, so nothing starts it again.
    assert.equal(await line.startNow(first), "noRoom");
    assert.equal(started.length, 2);
    started[1]?.end();
    const last = await nth(3, t.signal);
    assert.equal(last.application, second);
    last.end();
    started[0]?.end();
  }),
);

void test("an entry with no tab free for its form waits until one is", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, full, ask, nth } = lineOf(workspace);
    full.add(first);
    await ask(first);
    const waiting = { application: String(first), why: "forms", room: false };
    // Only while one has no room does the line name the applications that hold the pages.
    const holders = ["41", "42"];
    assert.deepEqual(await line.view(), { running: [], pages: 6, holders, entries: [waiting] });
    assert.equal(await line.startNow(first), "noRoom");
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

void test("a line whose workspace fails as an entry starts goes on once it works", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const disk = { fails: false };
    const failing: Workspace = (effect) =>
      disk.fails ? Promise.reject(new Error("Disk full")) : workspace(effect);
    const { line, failures, ask, nth, started } = lineOf(failing, {
      start: async ({ application }) => {
        if (application === second) disk.fails = true;
        else started.push({ application, end: () => undefined });
        await failing(statusOf(application));
      },
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    started[0]?.end();
    while (failures.length < 2) {
      t.signal.throwIfAborted();
      await setImmediate();
    }
    disk.fails = false;
    // The page reads the line again, which takes out the one that failed and starts the next.
    assert.deepEqual(await order(line), [third]);
    assert.equal((await nth(2, t.signal)).application, third);
    assert.equal(await line.placeOf(second), "out");
  }),
);

void test("an application the page counts as at work holds the line until it is over", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    // The person's Hand back is being saved, so its turn has not asked for its place yet.
    const over = line.holds(first);
    await ask(second);
    assert.deepEqual(await order(line), [second]);
    assert.equal(started.length, 0);
    over();
    const { application, end } = await nth(1, t.signal);
    assert.equal(application, second);
    end();
  }),
);

void test("Go on after a restart tells the page of each entry that waits again", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    await workspace(joinLine(second, {}));
    await workspace(joinLine(third, {}));
    const told: number[] = [];
    const { line, started, ask, nth } = lineOf(workspace, { changed: (id) => told.push(id) });
    void ask(first);
    await nth(1, t.signal);
    told.length = 0;
    await line.goOn();
    assert.deepEqual(told, [second, third]);
    started[0]?.end();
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

void test("a press on the line that fails is reported, and Start now starts nothing", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first] = await three(workspace);
    const broken = new Error("the disk is full");
    const { line } = lineOf(async () => {
      throw broken;
    });
    const failures: unknown[] = [];
    const calls = reported(line, (error) => failures.push(error));
    await calls.move(first, null);
    await calls.remove(first);
    assert.equal(await calls.startNow(first), "noRoom");
    await calls.goOn();
    assert.deepEqual(failures, [broken, broken, broken, broken]);
  }),
);

/** A phone that may still ask, or no more. */
const phone = (id: number, still = true) => phoneAsker(() => still, id);

void test("a phone moves the line and starts an entry, which stays whose it was", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const begun: Waiting[] = [];
    const { line, started, places, ask, nth } = lineOf(workspace, {
      start: async (one) => {
        begun.push(one);
        await workspace(startRun(one.application, "codex"));
      },
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third, { phone: 7, allowed: () => true });
    await line.move(third, second, phone(9));
    assert.deepEqual(await order(line), [third, second]);
    // The one it goes before started or left meanwhile. The page shows the line as it is now.
    await assert.rejects(line.move(second, first, phone(9)), Refused);
    await line.move(second, first);
    assert.deepEqual(await order(line), [third, second]);
    assert.equal(line.atWork(first), true);
    assert.equal(line.atWork(third), false);
    places.now = 3;
    assert.equal(await line.startNow(third, phone(9)), "started");
    assert.equal(await line.startNow(second, phone(9)), "started");
    assert.deepEqual(
      begun.map((one) => [one.application, one.phone]),
      [
        [third, { id: 7 }],
        [second, undefined],
      ],
    );
    started[0]?.end();
  }),
);

void test("a phone the person removed moves, starts and goes on with nothing", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    await workspace(joinLine(second, {}));
    await workspace(joinLine(third, {}));
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    const failures: unknown[] = [];
    const calls = reported(line, (error) => failures.push(error));
    for (const press of [
      calls.move(third, second, phone(7, false)),
      calls.startNow(third, phone(7, false)),
      calls.goOn(phone(7, false)),
    ])
      await assert.rejects(press, Refused);
    assert.deepEqual(await order(line), [second, third]);
    assert.deepEqual([started.length, line.waits(second), failures], [1, false, []]);
    started[0]?.end();
  }),
);

void test(
  "a phone's press that fails is reported on the desktop, and the phone hears so",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      const [first] = await three(workspace);
      const broken = new Error("the disk is full");
      const { line } = lineOf(async () => {
        throw broken;
      });
      const failures: unknown[] = [];
      const calls = reported(line, (error) => failures.push(error));
      await assert.rejects(calls.move(first, null, phone(7)), broken);
      await assert.rejects(calls.startNow(first, phone(7)), broken);
      await assert.rejects(calls.goOn(phone(7)), broken);
      assert.deepEqual(failures, [broken, broken, broken]);
    }),
);

void test(
  "what a removed phone asked for leaves the line at once, and nothing else does",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second, third] = await three(workspace);
      // Asked for before a restart.
      await workspace(joinLine(second, { phone: { id: 7 } }));
      const { line, started, refused, ask, nth } = lineOf(workspace);
      void ask(first, { phone: 7, allowed: () => true });
      await nth(1, t.signal);
      await ask(third, { phone: 9, allowed: () => true });
      await line.leaveOf(7);
      assert.deepEqual(await order(line), [third]);
      // The turn at work ends as the phone's others do, which is no matter of the line.
      assert.deepEqual([refused, line.atWork(first)], [[second], true]);
      assert.equal(await line.placeOf(second), "out");
      started[0]?.end();
      (await nth(2, t.signal)).end();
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

/** A turn whose run did not begin before the app quit. */
const begins = () => Promise.resolve();

// The app can quit while the turn at work still ends, and only the store tells the next start.
for (const [what, presses] of [
  ["Start now", (line: JobLine, id: number) => line.startNow(id)],
  ["a press that starts at once", (line: JobLine, id: number) => line.up(id, {}, begins)],
] as const)
  void test(
    `${what} on what a phone asked for is kept as the person's before a run begins`,
    LIMIT,
    () =>
      inWorkspace(async (workspace) => {
        const [first] = await three(workspace);
        await workspace(joinLine(first, { phone: { id: 7, again: true } }));
        const { line, quitting } = lineOf(workspace, { start: begins });
        quitting.now = true;
        await presses(line, first);
        const entry = { application: first, handedBack: false };
        assert.deepEqual(await workspace(waitingLine), [entry]);
      }),
  );

void test("an entry stays when whoever takes it out may not do so by then", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first] = await three(workspace);
    await workspace(joinLine(first, {}));
    const { line } = lineOf(workspace);
    let allowed = true;
    const removing = line.remove(first, () => allowed);
    allowed = false;
    await removing;
    assert.deepEqual(await order(line), [first]);
    await line.remove(first, () => true);
    assert.deepEqual(await order(line), []);
  }),
);
