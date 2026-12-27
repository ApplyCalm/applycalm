// The ticks on Your turn's addresses: each stands for the one address the person saw.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { WaitingJob } from "../../../src/renderer/frame/waiting-now.ts";
import {
  changedSince,
  tickedIn,
  toggled,
  unticked,
  untilRead,
} from "../../../src/renderer/turn/address-ticks.ts";

const job = (id: string, at: string, domain = `jobs.${id}.example`): WaitingJob => ({
  id,
  waiting: "site",
  role: `Role ${id}`,
  company: `Company ${id}`,
  status: "needsYou",
  changed: new Date(at),
  asked: { kind: "site", domain, address: `https://${domain}`, at, doubts: [] },
});
const EARLY = "2026-12-28T09:00:00.000Z";
const LATE = "2026-12-28T09:30:00.000Z";

void test("nothing is ticked until the person ticks it, and a second press takes it back", () => {
  const rows = [job("1", EARLY), job("2", EARLY)];
  assert.deepEqual(tickedIn(rows, new Map()), []);
  const ticks = toggled(new Map(), job("1", EARLY));
  assert.deepEqual(
    tickedIn(rows, ticks).map(({ id }) => id),
    ["1"],
  );
  assert.deepEqual(tickedIn(rows, toggled(ticks, job("1", EARLY))), []);
});

void test("an address that changed loses its tick, and says so until it is ticked again", () => {
  const ticks = toggled(new Map(), job("1", EARLY));
  const changed = job("1", LATE, "other.example");
  assert.deepEqual(tickedIn([changed], ticks), []);
  assert.equal(changedSince(changed, ticks), true);
  assert.equal(changedSince(job("1", EARLY), ticks), false);
  const again = toggled(ticks, changed);
  assert.equal(tickedIn([changed], again).length, 1);
  assert.equal(changedSince(changed, again), false);
});

void test("the tick goes with the answer, so the agent's next address was never ticked", () => {
  const ticks = toggled(toggled(new Map(), job("1", EARLY)), job("2", EARLY));
  const left = unticked(ticks, [job("1", EARLY)]);
  assert.equal(changedSince(job("1", LATE), left), false);
  assert.equal(tickedIn([job("2", EARLY)], left).length, 1);
  // The person can answer the address that came after the one they ticked, too.
  assert.equal(changedSince(job("2", LATE), unticked(ticks, [job("2", LATE)])), false);
});

void test("an answered address is gone at once, and a new one of its application is not", () => {
  const answered = new Map([["1", EARLY]]);
  assert.deepEqual(untilRead([job("1", EARLY)], answered), []);
  assert.equal(untilRead([job("1", LATE)], answered).length, 1);
});
