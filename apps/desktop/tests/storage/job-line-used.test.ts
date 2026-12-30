// The person's own page and the line (ARCHITECTURE §3.7): a press in the page of an application that
// waits, or a Send it on its form, takes back what they asked for before. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { leaveLine } from "@applycalm/core/leave-line";
import { LIMIT, lineOf, order, pressing, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";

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
    const app = lineOf(workspace, { workspace: pressing(workspace, then) });
    const { line, started, ask, nth } = app;
    void ask(first);
    await nth(1, t.signal);
    await ask(second, { handedBack: true });
    app.places.now = 2;
    let left: Promise<void> | undefined;
    then.press = () => {
      left = line.used(second);
    };
    // A tab was free for it, so the page shows no word of a full app.
    assert.equal(await line.startNow(second), "started");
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

void test("a Send it on the form of an entry takes it out, whatever its turn", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    // Its next turn is its first again, as after a Try again.
    await ask(second, { front: true, again: true });
    await line.used(second);
    assert.deepEqual(await order(line), [second], "a press alone takes nothing from a first turn");
    await line.used(second, "sent");
    assert.deepEqual(await order(line), []);
    const joining = ask(second, { front: true, again: true });
    void line.used(second, "sent");
    await joining;
    assert.deepEqual(await order(line), []);
    started[0]?.end();
  }),
);

void test("a deleted application has no page anybody left alone", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const { line } = lineOf(workspace);
    const [never, other] = [line.unusedSince(first), line.unusedSince(second)];
    await line.used(first);
    const since = line.unusedSince(first);
    assert.deepEqual([never(), since(), other()], [false, true, true]);
    line.forget(first);
    assert.deepEqual([never(), since(), other()], [false, false, true]);
  }),
);

void test(
  "an application deleted as its turn was to start leaves no word of the line",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second] = await three(workspace);
      const deletes = Promise.withResolvers<() => void>();
      // The delete comes as the turn is to start, so it starts no run.
      const { line, started, ask, nth } = lineOf(workspace, {
        start: async ({ application }) => deletes.resolve(line.holds(application)),
      });
      void ask(first);
      await nth(1, t.signal);
      await ask(second);
      started[0]?.end();
      const release = await deletes.promise;
      await workspace(leaveLine(second));
      line.forget(second);
      release();
      assert.deepEqual(await order(line), []);
      assert.equal(await line.placeOf(second), undefined);
    }),
);
