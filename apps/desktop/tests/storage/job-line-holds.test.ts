// What a Hand back being saved, a delete or a new request changes while the line is read or starts
// the next (T3_FEATURES §2). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { statusOf } from "@applycalm/core/applications";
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

void test("one asked for again as the page reads the line keeps its place", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const then: Then = {};
    const { line, started, failures, ask, nth } = lineOf(workspace, {
      workspace: pressing(workspace, then),
      start: () => Promise.reject(new Error("No agent")),
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    // Its start began no run, so the next read of the line takes it out.
    assert.equal(await line.startNow(second), true);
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
    const { line, started, ask, nth } = lineOf(workspace, {
      workspace: pressing(workspace, then),
      start: () => Promise.reject(new Error("No agent")),
    });
    void ask(first);
    await nth(1, t.signal);
    await ask(second);
    assert.equal(await line.startNow(second), true);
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
    assert.deepEqual(entry, { application: String(second), why: "turn", room: true });
    assert.equal(line.waits(second), true);
    assert.equal(await line.placeOf(third), "out");
    started[0]?.end();
    await working;
    const next = await nth(2, t.signal);
    assert.equal(next.application, second);
    next.end();
  }),
);
