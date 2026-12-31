// Which phone a notice may still go to, as its way ends or another one takes its place. Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as turnOfLoop } from "node:timers/promises";
import { removePhone } from "@applycalm/core/paired-devices";
import { NotPassedOn } from "@applycalm/server-contract/refusals";
import { asksSite, deskOn, passedOn, phoneOf, withPhone } from "./phone-notices-desk.ts";

void test("a phone that asks while the first try is under way is not told that it was reached", async () => {
  const desk = await deskOn();
  const { way, asker } = await phoneOf(desk, "Rana’s phone");
  desk.server.refuses.push(new NotPassedOn(), new NotPassedOn());
  const answer = Promise.withResolvers<void>();
  desk.state.slow = answer.promise;
  const first = desk.notices.set(way, asker);
  while (desk.server.refuses.length === 2) await turnOfLoop();
  const second = desk.notices.set(way, asker);
  answer.resolve();
  assert.deepEqual(await Promise.all([first, second]), [{ reached: false }, { reached: false }]);
});

void test("a phone turned off and on again meanwhile gets no second try of an old notice", async () => {
  const desk = await deskOn();
  const { asker } = await withPhone(desk);
  desk.server.refuses.push(new NotPassedOn());
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  await desk.notices.set(null, asker);
  const { way } = await phoneOf(desk, "Rana’s phone");
  assert.deepEqual(await desk.notices.set(way, asker), { reached: true });
  desk.server.notices.length = 0;
  await desk.pass();
  assert.deepEqual(passedOn(desk), []);
});

void test("a phone the person removed gets nothing before its way is deleted either", async () => {
  const desk = await deskOn();
  const { id } = await withPhone(desk);
  desk.server.refuses.push(new NotPassedOn());
  await desk.changed(await asksSite(desk, "Orchard Lane", "Gardener"));
  await desk.workspace(removePhone(id));
  await desk.changed(await asksSite(desk, "Harbor Grid", "Designer"));
  await desk.pass();
  assert.deepEqual(passedOn(desk), []);
});
