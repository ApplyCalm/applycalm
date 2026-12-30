// What Start now leaves of an entry that has to wait still, and what a restart does with those that
// waited (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { endWorkingRuns, goesOn } from "@applycalm/core/resume";
import { startRun } from "@applycalm/core/runs";
import { LIMIT, lineOf, order, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";

void test("a page used after Start now put its entry first is the person's again", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const before = lineOf(workspace, { places: () => 0 });
    await before.ask(second, { handedBack: true });
    // The app starts again, where it waits for Continue.
    const { line, started, ask, nth } = lineOf(workspace);
    void ask(first);
    await nth(1, t.signal);
    assert.equal(await line.startNow(second), "first");
    await line.used(second);
    assert.deepEqual(await order(line), []);
    started[0]?.end();
  }),
);

void test("what the app closed on goes on before those that waited then", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first, second, waited] = await three(workspace);
    for (const one of [first, second]) await workspace(startRun(one, "codex"));
    const { line, ask } = lineOf(workspace, { places: () => 0 });
    await ask(waited);
    const stood: number[] = [];
    await line.goOnWith([first, second], async (one) => stood.push(one) > 0);
    assert.deepEqual(await order(line), [first, second, waited]);
    assert.deepEqual(new Set(stood), new Set([first, second]));
  }),
);

void test("one taken out of the line starts at no later start of the app", LIMIT, () =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    for (const one of [first, second]) await workspace(startRun(one, "codex"));
    await workspace(endWorkingRuns);
    const { line } = lineOf(workspace, { places: () => 0 });
    await line.goOnWith([first, second], async () => true);
    await line.remove(first);
    assert.deepEqual(await workspace(goesOn), []);
  }),
);
