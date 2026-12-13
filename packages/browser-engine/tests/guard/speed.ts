// Times the guard's reads in this thread's CPU time, against a fixed job of string work timed the
// same way, so a test fails when the guard is slow for this computer, fast or slow.
import assert from "node:assert/strict";
import { test } from "node:test";

// Bun's node:test lifts its 5 s limit for a test given a timeout and holds no synchronous test to
// it, so the CPU bounds below are what fail a slow test.
const SPEED = { timeout: 120_000 };

// A read past this much CPU fails at once, so a guard that hangs on one input does not hold the
// test while its other reads run.
const READ_MS = 5_000;

// The kind of work the guard does: each letter in its one form, lower case, cut into words.
const JOB_TEXT = "Card number (optional) / رقم البطاقة: ١٢٣ ﷺ ".repeat(40_000);

/** The CPU time this thread has spent so far, in milliseconds. */
function cpuMs(): number {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}

/** The start of `input` as JSON, each character outside printable ASCII as its escape. */
export function shown(input: unknown): string {
  return JSON.stringify(input)
    .slice(0, 60)
    .replaceAll(/[^\x20-\x7E]/gu, (char) => `\\u{${(char.codePointAt(0) ?? 0).toString(16)}}`);
}

/** The fewest CPU milliseconds of three that `read` takes, failing at once on one past `READ_MS`. */
export function fewestMs(read: () => unknown, label: string): number {
  const times: number[] = [];
  for (const _ of [1, 2, 3]) {
    const started = cpuMs();
    read();
    const spent = cpuMs() - started;
    assert.ok(spent < READ_MS, `${label}: one read took ${spent.toFixed(1)} ms of CPU`);
    times.push(spent);
  }
  return Math.min(...times);
}

/** The fixed job's count of words, so its work is not dropped as unused. */
function job(): number {
  const words =
    JOB_TEXT.normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.map((word) => word.replaceAll(/\p{M}/gu, ""))).size;
}

/** Asserts that `ms` is under three times `base` and `slack` more, and names both times if not. */
export function within(ms: number, base: number, slack: number, label: string): void {
  assert.ok(
    ms < 3 * base + slack,
    `${label}: ${ms.toFixed(1)} ms of CPU against ${base.toFixed(1)} ms`,
  );
}

/**
 * A guard speed test that fails past `most` times the fixed job's CPU, so a guard slow on every
 * field fails though each comparison holds. `most` is four times the test's ratio under coverage
 * on a laptop, rounded up to 5, so a guard five times slower fails under coverage on any computer.
 */
export function speedTest(name: string, most: number, body: () => void): void {
  void test(name, SPEED, () => {
    const unit = fewestMs(job, "the fixed job");
    const started = cpuMs();
    body();
    const spent = cpuMs() - started;
    assert.ok(
      spent < most * unit,
      `${spent.toFixed(1)} ms of CPU, over ${most} times the fixed job's ${unit.toFixed(1)} ms`,
    );
  });
}
