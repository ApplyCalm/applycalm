// Which of several applications try an AI account at its usage limit, with places for more than one
// at work (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseAgent } from "@applycalm/core/agent-choices";
import { choiceOfShown } from "../../src/main/run-agent.ts";
import { LIMIT, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { before, metUntimed, restingLine } from "./line-rests-setup.ts";
import { CODEX, codexHome, inHours, OWN, ran, WORK } from "./stand-in-setup.ts";

const startedOf = ({ started }: Pick<ReturnType<typeof restingLine>, "started">) =>
  started.map(({ application }) => application);

void test("two accounts on one sign-in get one try between them", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    // The same folder as the person's own Codex, by another name.
    const settings = { ...CODEX, codexAccounts: [{ ...WORK, home: codexHome }] };
    const app = restingLine(workspace, {}, settings);
    await workspace(chooseAgent(second, choiceOfShown({ ...OWN, account: WORK.id })));
    await metUntimed(before(workspace, 1.1), third, OWN);
    app.places.now = 0;
    for (const one of [first, second]) await app.ask(one);
    app.places.now = 2;
    await app.line.next();
    await app.nth(1, t.signal);
    const [entry] = (await app.line.view()).entries;
    assert.deepEqual(startedOf(app), [first]);
    // It rests on its own account's name, whoever tries the sign-in.
    assert.deepEqual([entry?.rests?.trying, entry?.rests?.agent.accountName], [true, WORK.name]);
    await ran(workspace, first, OWN);
    app.started[0]?.end();
    assert.equal((await app.nth(2, t.signal)).application, second);
    app.started[1]?.end();
  }),
);

void test("one asked for while another tries its account waits for how that ends", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    app.places.now = 3;
    await metUntimed(before(workspace, 1.1), third, OWN);
    void app.ask(first);
    await app.nth(1, t.signal);
    await app.ask(second);
    assert.deepEqual(startedOf(app), [first]);
    assert.equal((await app.line.view()).entries[0]?.rests?.trying, true);
    // Start now is the person's own word to try it all the same.
    assert.equal(await app.line.startNow(second), "started");
    await app.nth(2, t.signal);
    for (const turn of app.started) turn.end();
  }),
);

void test("one put first before its account met a limit rests all the same", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    void app.ask(first);
    await app.nth(1, t.signal);
    await app.ask(second);
    assert.equal(await app.line.startNow(second), "first");
    const reset = inHours(3);
    await ran(workspace, third, OWN, reset);
    assert.deepEqual(await app.says(), [reset]);
    app.started[0]?.end();
    await app.line.next();
    assert.deepEqual(startedOf(app), [first]);
  }),
);

void test(
  "Start now with no place free is kept for one whose account is at its limit",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second, third] = await three(workspace);
      const app = restingLine(workspace);
      void app.ask(first);
      await app.nth(1, t.signal);
      await ran(workspace, third, OWN, inHours(3));
      await app.ask(second);
      assert.equal((await app.says()).length, 1);
      assert.equal(await app.line.startNow(second), "first");
      assert.deepEqual(await app.says(), [undefined]);
      app.started[0]?.end();
      assert.equal((await app.nth(2, t.signal)).application, second);
      app.started[1]?.end();
    }),
);
