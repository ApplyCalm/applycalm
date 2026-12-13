// Times the guard's reads in this thread's CPU time, which other work on the machine does not add
// to, so a speed test compares the guard's work and not the machine's load.
import assert from "node:assert/strict";

/** Bun limits a test's wall time, which a busy machine stretches; `fewestMs` bounds the work. */
export const SPEED = { timeout: 120_000 };

// Over ten times the slowest read these tests make on a laptop, so a guard slow on every field
// fails though each comparison holds.
const READ_MS = 5_000;

/** The CPU time this thread has spent so far, in milliseconds. */
export function cpuMs(): number {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}

/** The fewest CPU milliseconds of three that `read` takes, each of them under `READ_MS`. */
export function fewestMs(read: () => unknown): number {
  const times = [1, 2, 3].map(() => {
    const started = cpuMs();
    read();
    return cpuMs() - started;
  });
  const most = Math.max(...times);
  assert.ok(most < READ_MS, `one read took ${most.toFixed(1)} ms of CPU`);
  return Math.min(...times);
}

/** Asserts that `ms` is under three times `base` and `slack` more, and names both times if not. */
export function within(ms: number, base: number, slack: number, label: string): void {
  assert.ok(
    ms < 3 * base + slack,
    `${label}: ${ms.toFixed(1)} ms of CPU against ${base.toFixed(1)} ms`,
  );
}
