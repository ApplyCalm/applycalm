import assert from "node:assert/strict";
import { test } from "node:test";
import { findGuardCoverageFaults } from "../guard-coverage.ts";

const ACT = "packages/browser-engine/src/guard/act.ts";
const NAVIGATE = "packages/browser-engine/src/guard/navigate.ts";

/** One file's record in Bun's LCOV: its functions and lines found and hit. */
const record = (file: string, functions: [number, number], lines: [number, number]) =>
  [
    `SF:${file}`,
    `FNF:${functions[0]}`,
    `FNH:${functions[1]}`,
    `LF:${lines[0]}`,
    `LH:${lines[1]}`,
    "end_of_record",
  ].join("\n");

const messagesOf = (files: readonly string[], lcov: string) =>
  findGuardCoverageFaults(files, lcov).map((finding) => `${finding.file}: ${finding.message}`);

void test("a guard whose tests run every line and every function passes", () => {
  const lcov = ["TN:", record(ACT, [10, 10], [83, 83]), record(NAVIGATE, [9, 9], [34, 34])];
  assert.deepEqual(messagesOf([ACT, NAVIGATE], lcov.join("\n")), []);
});

void test("a line or a function of the guard its tests never run is a fault", () => {
  const lcov = [record(ACT, [10, 9], [83, 83]), record(NAVIGATE, [9, 9], [34, 31])];
  assert.deepEqual(messagesOf([ACT, NAVIGATE], lcov.join("\n")), [
    `${ACT}: The guard's tests run 9 of its 10 functions.`,
    `${NAVIGATE}: The guard's tests run 31 of its 34 lines.`,
  ]);
});

void test("a file of the guard no test of the guard loads is a fault", () => {
  const lcov = record(ACT, [10, 10], [83, 83]);
  assert.deepEqual(messagesOf([ACT, NAVIGATE], lcov), [
    `${NAVIGATE}: No test of the guard loads it.`,
  ]);
});

void test("a file outside the guard counts for nothing", () => {
  const lcov = [
    record(ACT, [10, 10], [83, 83]),
    record("packages/core/src/run.ts", [4, 1], [9, 2]),
  ];
  assert.deepEqual(messagesOf([ACT], lcov.join("\n")), []);
});

void test("a report that is cut short or gives no numbers is a fault, whatever it says", () => {
  const whole = record(ACT, [10, 10], [83, 83]);
  const cut = "The report of the guard's coverage is cut short.";
  for (const lost of ["\nend_of_record", "\nLH:83\nend_of_record", whole.slice(`SF:${ACT}`.length)])
    assert.deepEqual(messagesOf([ACT], whole.slice(0, -lost.length)), [
      `packages/browser-engine/src/guard/: ${cut}`,
    ]);
  assert.deepEqual(messagesOf([ACT], whole.replace("LH:83", "LH:many")), [
    `${ACT}: The report gives no count of its lines.`,
  ]);
  assert.deepEqual(messagesOf([ACT], whole.replace("FNF:10\n", "")), [
    `${ACT}: The report gives no count of its functions.`,
  ]);
});

void test("a report that counts more run than there are is a fault, and none of none is not", () => {
  assert.deepEqual(messagesOf([ACT], record(ACT, [2, 3], [4, 5])), [
    `${ACT}: The report counts 3 of its 2 functions as run.`,
    `${ACT}: The report counts 5 of its 4 lines as run.`,
  ]);
  assert.deepEqual(messagesOf([ACT], record(ACT, [0, 0], [0, 0])), []);
});
