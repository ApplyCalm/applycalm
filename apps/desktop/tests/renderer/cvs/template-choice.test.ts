import assert from "node:assert/strict";
import { test } from "node:test";
import type { CvTemplate } from "@applycalm/resume-engine/templates";
import { templateChoices } from "../../../src/renderer/cvs/template-choice.ts";

const REFUSED = new Error("refused");

const tick = () => new Promise(setImmediate);

function later(list: PromiseWithResolvers<void>[]) {
  const one = Promise.withResolvers<void>();
  list.push(one);
  return one.promise;
}

/** Choices whose saves and reads end when the test says so, on a store that held Classic. */
function choices() {
  const saves: PromiseWithResolvers<void>[] = [];
  const reads: PromiseWithResolvers<void>[] = [];
  const shown = new Map<string, CvTemplate>();
  const lost: unknown[] = [];
  const kept = new Map<string, CvTemplate>();
  const choose = templateChoices({
    async save(cv, template) {
      await later(saves);
      kept.set(cv, template);
    },
    show: (cv, template) => void shown.set(cv, template),
    saved: async (cv) => {
      await later(reads);
      const held = kept.get(cv) ?? "clean-classic";
      return () => void shown.set(cv, held);
    },
    replaced: (error) => void lost.push(error),
  });
  return { choose, saves, reads, shown, lost };
}

void test("a template that was saved shows the CV as it is saved, with the file that goes now", async () => {
  const { choose, saves, reads, shown } = choices();
  const chosen = choose("1", "compact");
  shown.delete("1");
  saves[0]?.resolve();
  await tick();
  assert.equal(reads.length, 1);
  reads[0]?.resolve();
  await chosen;
  assert.equal(shown.get("1"), "compact");
});

void test("a template saved after a newer choice leaves the page to that one", async () => {
  const { choose, saves, reads, shown } = choices();
  const first = choose("1", "compact");
  const second = choose("1", "modern");
  saves[0]?.resolve();
  await first;
  assert.deepEqual([shown.get("1"), reads.length], ["modern", 0]);
  saves[1]?.resolve();
  await tick();
  reads[0]?.resolve();
  await second;
  assert.equal(shown.get("1"), "modern");
});

void test("a template that was not saved goes back to the saved one, and its choice fails", async () => {
  const { choose, saves, reads, shown } = choices();
  const failed = assert.rejects(choose("1", "compact"), REFUSED);
  assert.equal(shown.get("1"), "compact");
  saves[0]?.reject(REFUSED);
  await tick();
  reads[0]?.resolve();
  await failed;
  assert.equal(shown.get("1"), "clean-classic");
});

void test("a save that fails after a newer choice changes nothing on the page", async () => {
  const { choose, saves, reads, shown, lost } = choices();
  const first = choose("1", "compact");
  const second = choose("1", "modern");
  saves[0]?.reject(REFUSED);
  await first;
  assert.deepEqual([shown.get("1"), reads.length], ["modern", 0]);
  saves[1]?.resolve();
  await tick();
  reads[0]?.resolve();
  await second;
  assert.equal(shown.get("1"), "modern");
  assert.deepEqual(lost, [REFUSED]);
});

void test("a newer choice made while the saved one is read stays on the page", async () => {
  const { choose, saves, reads, shown, lost } = choices();
  const first = choose("1", "compact");
  saves[0]?.reject(REFUSED);
  await tick();
  const second = choose("1", "modern");
  reads[0]?.resolve();
  await first;
  assert.equal(shown.get("1"), "modern");
  saves[1]?.resolve();
  await tick();
  reads[1]?.resolve();
  await second;
  assert.equal(shown.get("1"), "modern");
  assert.deepEqual(lost, [REFUSED]);
});

void test("a choice on another CV leaves a failed one its message", async () => {
  const { choose, saves, reads, shown } = choices();
  const failed = assert.rejects(choose("1", "compact"), REFUSED);
  const other = choose("2", "modern");
  saves[0]?.reject(REFUSED);
  saves[1]?.resolve();
  await tick();
  for (const read of reads) read.resolve();
  await Promise.all([failed, other]);
  assert.deepEqual(
    [...shown],
    [
      ["1", "clean-classic"],
      ["2", "modern"],
    ],
  );
});
