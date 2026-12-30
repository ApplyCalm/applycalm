// What the person looks for in a list read before: a wish taken off, put back and added. Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { setWish } from "@applycalm/core/job-looks";
import { addEntry } from "@applycalm/core/profile";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { ENTRY, flowOn, HERE, judged, LISTED, SITE, started } from "./find-flow-setup.ts";

void test("a wish taken off keeps its answers, so it can come back with no AI", async () => {
  let task = "";
  const { flow, look, workspace, seen } = await flowOn({
    turns: [() => fakeHarness([LISTED], {}, (words) => Promise.resolve(void (task = words)))],
    profile: false,
  });
  const search = started(await flow.here(HERE));
  await look(search);
  await workspace(setWish(search, "Berlin or remote", false));
  await flow.here({ ...HERE, search: String(search), wishes: [] });
  const off = await look(search);
  assert.match(task, /Berlin or remote/);
  assert.deepEqual(off.wishes, [{ text: "Berlin or remote", on: false }]);
  const turns = seen.turns;
  await workspace(setWish(search, "Berlin or remote", true));
  const back = await look(search);
  assert.deepEqual(back.wishes, [{ text: "Berlin or remote", on: true }]);
  assert.deepEqual(
    back.jobs.map(({ wishes }) => wishes),
    [{ "Berlin or remote": "yes" }, { "Berlin or remote": "no" }],
  );
  assert.equal(seen.turns, turns);
});

void test("something added to a list compares its jobs again, with no page read", async () => {
  let task = "";
  const { flow, look, workspace, seen } = await flowOn({
    turns: [
      () => fakeHarness([LISTED]),
      () => fakeHarness([judged(2)]),
      () => fakeHarness([judged(2)], {}, (words) => Promise.resolve(void (task = words))),
    ],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  await look(search);
  started(await flow.addWish({ search: String(search), text: "Four days a week" }));
  const { wishes, jobs, stage } = await look(search);
  assert.deepEqual(wishes.at(-1), { text: "Four days a week", on: true });
  assert.match(task, /Four days a week/);
  assert.equal(stage, "done");
  assert.ok(jobs.every(({ verdict }) => verdict === "look"));
  assert.deepEqual([seen.reads, seen.turns], [1, 3]);
});

void test("a job of a list on a site an organisation keeps the agent off by now goes to no AI again", async (t) => {
  t.after(() => keepOffSites([]));
  const { flow, look, workspace, seen } = await flowOn({
    turns: [() => fakeHarness([LISTED]), () => fakeHarness([judged(2)])],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  const { jobs, stage } = await look(search);
  assert.deepEqual([jobs.length, stage, seen.turns], [2, "done", 2]);
  keepOffSites([SITE]);
  started(await flow.addWish({ search: String(search), text: "Four days a week" }));
  const after = await look(search);
  assert.equal(after.stage, "done");
  assert.ok(after.jobs.every(({ verdict }) => verdict === null));
  assert.equal(seen.turns, 2);
});
