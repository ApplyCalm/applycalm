// Start now on an application that waits by a yes for a reset, and what the person or the store does
// as the press is kept. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { setSettled } from "@applycalm/core/settle";
import { listThreadStates, setSnoozed } from "@applycalm/core/threads";
import { waitingLine } from "@applycalm/core/waiting-line";
import { phoneAsker, THE_PAGE } from "../../src/main/asker.ts";
import { LIMIT, app, type App } from "./limit-line-setup.ts";

const PHONE = phoneAsker(() => true, 9);
const ASIDE = {
  snooze: ({ workspace, application }: App) =>
    workspace(setSnoozed(application, "2999-01-01T00:00:00.000Z")),
  settle: ({ workspace, application }: App) => workspace(setSettled(application, true)),
};
for (const [where, asker] of [
  ["the computer", THE_PAGE],
  ["a phone", PHONE],
] as const)
  for (const how of ["snooze", "settle"] as const)
    void test(
      `a ${how} right after Start now on ${where} read the line stands`,
      LIMIT,
      async (t) => {
        const at = await app(t.signal);
        const { going } = await at.busy();
        await at.goesOn();
        const { line } = at.jobs;
        assert.ok(line);
        let aside: unknown;
        at.afterRead.press = async () => {
          await ASIDE[how](at);
          aside = await at.workspace(listThreadStates);
        };
        assert.equal(await line.startNow(at.application, asker), false);
        assert.notEqual(aside, undefined);
        assert.deepEqual(await at.workspace(listThreadStates), aside);
        assert.deepEqual(await at.workspace(waitingLine), []);
        at.release();
        await going;
        await at.until(async () => (await line.view()).running === null);
        assert.equal(await at.began(), false);
        assert.equal(at.state.turns, 1);
        assert.deepEqual(await at.workspace(listThreadStates), aside);
      },
    );

void test("a form sent as a phone's Start now is kept starts nothing", LIMIT, async (t) => {
  const at = await app(t.signal);
  const { going } = await at.busy();
  await at.goesOn();
  const { line } = at.jobs;
  assert.ok(line);
  at.afterRead.save = () => void line.used(at.application, "sent");
  assert.equal(await line.startNow(at.application, PHONE), true);
  assert.equal(line.atWork(at.application), false);
  at.release();
  await going;
  await at.until(async () => (await line.view()).running === null);
  assert.equal(at.afterRead.save, undefined);
  assert.equal(at.state.turns, 1);
  assert.equal(await at.began(), false);
});

void test("a phone's Start now that could not be kept wakes nothing", LIMIT, async (t) => {
  const at = await app(t.signal);
  const { going } = await at.busy();
  await at.goesOn();
  const quits = at.jobs.quit();
  at.release();
  await Promise.all([quits, going]);
  const { line } = at.restarted();
  assert.ok(line);
  at.afterRead.save = () => Promise.reject(new Error("The disk is full"));
  const pressed = line.startNow(at.application, PHONE);
  await assert.rejects(pressed, /The disk is full/);
  await line.next();
  const { running, entries } = await line.view();
  assert.equal(running, null);
  assert.deepEqual(
    entries.map(({ why }) => why),
    ["restart"],
  );
  assert.equal(at.state.turns, 1);
});
