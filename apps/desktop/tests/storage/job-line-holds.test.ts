// What a Hand back being saved, a delete or a new request changes while the line is read or starts
// the next, and an entry that started with no run (T3_FEATURES §2). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { statusOf } from "@applycalm/core/applications";
import { waitingLine } from "@applycalm/core/waiting-line";
import type { Asks } from "../../src/main/job-next.ts";
import { LIMIT, lineOf, order, pressing, type Then, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";

void test("a Hand back saved as the next is picked keeps it waiting", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const then: Then = {};
    const { line, started, ask, nth } = lineOf(workspace, { workspace: pressing(workspace, then) });
    const working = ask(first);
    await nth(1, t.signal);
    await ask(second);
    const over = Promise.withResolvers<() => void>();
    then.press = () => over.resolve(line.holds(third));
    started[0]?.end();
    await working;
    const release = await over.promise;
    assert.deepEqual(await order(line), [second]);
    assert.equal(started.length, 1);
    release();
    const next = await nth(2, t.signal);
    assert.equal(next.application, second);
    next.end();
  }),
);

void test("a press on what a phone asked for waits for a Hand back saved meanwhile", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const then: Then = {};
    const starts: Asks[] = [];
    const { line, started, full, ask, nth } = lineOf(workspace, {
      workspace: pressing(workspace, then),
      start: (_, asks) => Promise.resolve(void starts.push(asks)),
    });
    // It waits for room while nobody works.
    full.add(first);
    await ask(first, { phone: 7, allowed: () => true });
    full.clear();
    const over = Promise.withResolvers<() => void>();
    then.press = () => over.resolve(line.holds(second));
    await Promise.race([ask(first), nth(1, t.signal)]);
    const release = await over.promise;
    assert.equal(started.length, 0);
    assert.deepEqual(await workspace(waitingLine), [{ application: first, handedBack: false }]);
    release();
    while (starts.length === 0) {
      t.signal.throwIfAborted();
      await setImmediate();
    }
    // The person asked for it at the computer, so no phone has a say in its turn.
    assert.equal(starts[0]?.phone, undefined);
    assert.equal(starts[0]?.allowed, undefined);
  }),
);

void test("one asked for again as the page reads the line keeps its place", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const then: Then = {};
    const { line, started, failures, places, ask, nth } = lineOf(workspace, {
      workspace: pressing(workspace, then),
      start: () => Promise.reject(new Error("No agent")),
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    places.now = 2;
    // Its start began no run, so the next read of the line takes it out.
    assert.equal(await line.startNow(second), "started");
    places.now = 1;
    let again: Promise<void> | undefined;
    then.press = async () => {
      again = ask(second, { front: true });
      // A request the read does not hold up has joined by then.
      for (let rounds = 0; rounds < 20; rounds += 1) await setImmediate();
    };
    await line.view();
    await again;
    assert.match(String(failures[0]), /No agent/);
    assert.deepEqual(await order(line), [second]);
    assert.equal(line.waits(second), true);
    assert.equal(await workspace(statusOf(second)), "in_progress");
    started[0]?.end();
  }),
);

void test("a turn that starts as the page reads the line keeps its status", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const then: Then = {};
    const { line, started, places, ask, nth } = lineOf(workspace, {
      workspace: pressing(workspace, then),
      start: () => Promise.reject(new Error("No agent")),
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    places.now = 2;
    assert.equal(await line.startNow(second), "started");
    const over = Promise.withResolvers<() => void>();
    // The person gave its page back, and that is being saved.
    then.press = () => over.resolve(line.holds(second));
    await line.view();
    const release = await over.promise;
    assert.equal(await workspace(statusOf(second)), "in_progress");
    release();
    started[0]?.end();
  }),
);

void test("an application the person deletes is not among those at work", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const { line, started, quitting, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    quitting.deleted.add(third);
    const over = line.holds(third);
    // Beside two at work the page would not say which one the second waits for.
    assert.deepEqual((await line.view()).running, [String(first)]);
    over();
    started[0]?.end();
  }),
);

void test("a delete that fails leaves an application in the line as it was", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    const working = ask(first);
    await nth(1, t.signal);
    await ask(second);
    await ask(third);
    await line.remove(third);
    // A delete holds the line for its application until it is over.
    for (const application of [second, third]) line.holds(application)();
    const [entry] = (await line.view()).entries;
    assert.deepEqual(entry, {
      application: String(second),
      why: "turn",
      room: true,
      first: true,
    });
    assert.equal(line.waits(second), true);
    assert.equal(await line.placeOf(third), "out");
    started[0]?.end();
    await working;
    const next = await nth(2, t.signal);
    assert.equal(next.application, second);
    next.end();
  }),
);

void test("the page hears of a Start now that began no run beside a turn at work", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const told: number[] = [];
    const { line, places, ask, nth, started } = lineOf(workspace, {
      start: async () => undefined,
      changed: (id) => told.push(id),
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    told.length = 0;
    places.now = 2;
    assert.equal(await line.startNow(second), "started");
    while (told.length === 0) {
      t.signal.throwIfAborted();
      await setImmediate();
    }
    assert.deepEqual(told, [second]);
    // So it reads the line again, where the application waits no more.
    assert.deepEqual(await order(line), []);
    assert.equal(line.atWork(first), true);
    started[0]?.end();
  }),
);
