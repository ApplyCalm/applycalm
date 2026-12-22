// ENGINEERING §3.2: the tests a pull request changes fail on the source it started from. It runs
// them twice, on the change, where they pass, and in a copy of the base, where one or more fails.
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { gitIn, withoutRepository } from "./lib.ts";
import { ELECTRON_TESTS } from "./run-bun-unit.ts";
import { runAll, runInOwnTemp, type Task, type TaskResult } from "./run-parallel.ts";
import {
  changesBetween,
  currentPullRequest,
  exemptionsOf,
  kindOf,
  type Change,
  type PullRequest,
} from "./tests-changed.ts";

export interface Verdict {
  readonly ok: boolean;
  readonly message: string;
}

export interface Range {
  readonly root: string;
  readonly base: string;
  readonly head: string;
}

const onElectron = (path: string): boolean =>
  ELECTRON_TESTS.some((prefix) => path.startsWith(prefix));

/** The changed tests, by the program that runs them. An end-to-end test needs a built app. */
export function planTests(changes: readonly Change[]) {
  const tests = changes
    .filter((change) => kindOf(change) === "test" && change.adds)
    .map((change) => change.path);
  const units = tests.filter((path) => !/\.e2e\.tsx?$/.test(path));
  return {
    bun: units.filter((path) => !onElectron(path)),
    electron: units.filter(onElectron),
    e2e: tests.length - units.length,
  };
}

function electronPath(root: string): string {
  const path: unknown = createRequire(join(root, "packages/core/package.json"))("electron");
  if (typeof path !== "string") throw new Error("electron gave no path to its binary");
  return path;
}

type Plan = ReturnType<typeof planTests>;

/** The commands that run `plan` in `cwd`. Both runs use the Electron of `root`, the change's own. */
function tasksOf(plan: Plan, root: string, cwd: string): Task[] {
  const tasks: Task[] = [];
  if (plan.bun.length > 0) {
    const files = plan.bun.map((path) => `./${path}`);
    tasks.push({ name: "bun", command: "bun", args: ["test", ...files], cwd });
  }
  if (plan.electron.length > 0) {
    tasks.push({
      name: "electron",
      command: electronPath(root),
      // A test that waits for what the base never does fails here, and does not hang.
      args: ["--test", "--test-timeout=60000", ...plan.electron],
      env: { ELECTRON_RUN_AS_NODE: "1" },
      cwd,
    });
  }
  return tasks;
}

const failed = (results: readonly TaskResult[]) => results.filter((result) => result.code !== 0);

/**
 * The count of failed tests, or of errors outside them, that Bun ends with. Node counts a test that
 * ran too long by itself.
 */
const FAILED_TESTS = /^(?: *[1-9]\d* (?:fail|errors?)|[ℹ#] (?:fail|cancelled) [1-9]\d*)$/m;

/** What kept a runner from its tests' end, or undefined when each that failed names failed tests. */
export function runFault(results: readonly TaskResult[]): string | undefined {
  const broken = failed(results).filter(
    ({ output }) => !FAILED_TESTS.test(stripVTControlCharacters(output)),
  );
  if (broken.length === 0) return undefined;
  const causes = broken.map(({ name, code, output }) => `${name} ended with ${code}:\n${output}`);
  return `[red-check] The changed tests did not run to their end.\n${causes.join("\n")}`;
}

/** Makes a copy of the base in `copy`, with its packages, and puts the change's test files in it. */
async function copyBase(range: Range, copy: string, changes: readonly Change[]): Promise<void> {
  const { root, base, head } = range;
  gitIn(root, ["clone", "--quiet", "--shared", "--no-checkout", resolve(root), copy]);
  gitIn(copy, ["checkout", "--quiet", "--detach", gitIn(root, ["merge-base", base, head]).trim()]);
  const [install] = await runAll(
    [
      {
        name: "install",
        command: "bun",
        args: ["install", "--frozen-lockfile", "--ignore-scripts"],
        cwd: copy,
      },
    ],
    withoutRepository(),
  );
  if (install?.code !== 0)
    throw new Error(`The base's packages did not install:\n${install?.output}`);
  const kinds = new Set(changes.map(kindOf));
  const isHelpersOnly = !(["source", "words", "spike"] as const).some((kind) => kinds.has(kind));
  // When only helpers changed, one with a changed test of its own is the code under test, so the
  // base keeps its own. Beside other code it would fail there and prove nothing about that code.
  const tested = new Set(
    changes
      .filter((change) => isHelpersOnly && kindOf(change) === "test" && change.adds)
      .map(({ path }) => path.replace(/\.test\.tsx?$/, "")),
  );
  const tests = changes.filter(
    (change) =>
      ["test", "support"].includes(kindOf(change)) &&
      !tested.has(change.path.replace(/\.tsx?$/, "")),
  );
  for (const { path, removed } of tests) {
    if (removed) rmSync(join(copy, path), { force: true });
    else gitIn(copy, ["checkout", "--quiet", gitIn(root, ["rev-parse", head]).trim(), "--", path]);
  }
}

/** Runs the changed tests of `range` on the change and on its base, and judges what came of it. */
export async function redCheck(range: Range, pull: PullRequest): Promise<Verdict> {
  const skips = exemptionsOf(pull).find((name) => name === "refactor" || name === "tests-only");
  if (skips !== undefined) return { ok: true, message: `Skipped: the label "${skips}" is set.` };
  const changes = changesBetween(range.root, range.base, range.head);
  const plan = planTests(changes);
  const count = plan.bun.length + plan.electron.length;
  if (count === 0) {
    const why =
      plan.e2e > 0
        ? "only end-to-end tests changed, which this job does not run"
        : "no test gained a line";
    return { ok: true, message: `Nothing to run: ${why}.` };
  }
  const results = await runInOwnTemp(tasksOf(plan, range.root, range.root));
  const fault = runFault(results);
  if (fault !== undefined) return { ok: false, message: fault };
  const now = failed(results);
  if (now.length > 0) {
    const output = now.map((result) => result.output).join("\n");
    return {
      ok: false,
      message: `${output}\nThe changed tests fail with the change too, so they prove nothing.`,
    };
  }
  const copy = mkdtempSync(join(tmpdir(), "applycalm-red-check-"));
  try {
    await copyBase(range, copy, changes);
    const before = await runInOwnTemp(tasksOf(plan, range.root, copy));
    const stopped = runFault(before);
    if (stopped !== undefined) return { ok: false, message: `On the base: ${stopped}` };
    if (failed(before).length > 0) {
      return {
        ok: true,
        message: `Changed test files: ${count}. One or more fails without the change, as the rule asks.`,
      };
    }
  } finally {
    rmSync(copy, { recursive: true, force: true, maxRetries: 3 });
  }
  if (plan.e2e > 0) {
    const message = `The changed unit tests pass without the change. That leaves the proof to the ${plan.e2e} changed end-to-end tests, which this job does not run.`;
    return { ok: true, message };
  }
  return {
    ok: false,
    message: `[red-check] The ${count} changed test files pass without the change: ${[...plan.bun, ...plan.electron].join(", ")}\n  Fix: Make a test fail without the change. When no source changes, ask a maintainer for the label "tests-only".`,
  };
}

async function main(): Promise<void> {
  const [base, head] = process.argv.slice(2);
  if (base === undefined || head === undefined) {
    console.error("usage: bun checks/red-check.ts <base> <head>");
    process.exit(2);
  }
  const verdict = await redCheck({ root: process.cwd(), base, head }, currentPullRequest());
  if (verdict.ok) console.log(verdict.message);
  else console.error(verdict.message);
  process.exitCode = verdict.ok ? 0 : 1;
}

if (import.meta.main) await main();
