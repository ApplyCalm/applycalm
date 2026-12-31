import type { SpawnSyncReturns } from "node:child_process";
import type { TestEvent } from "node:test/reporters";
import { stripVTControlCharacters } from "node:util";

type Result = Pick<SpawnSyncReturns<string>, "error" | "status" | "signal" | "stdout" | "stderr">;

export function nodeTestArgs(file: string) {
  if (file === "failing-test.ts") return ["--test", "--test-reporter=./control.ts", file];
  return ["--test", file];
}

// Node sends the assertion across a process boundary for --test. Its fields
// survive the trip, but its AssertionError prototype does not.
function deliberate(cause: unknown) {
  return (
    cause instanceof Error &&
    cause.name === "AssertionError" &&
    "code" in cause &&
    cause.code === "ERR_ASSERTION" &&
    "operator" in cause &&
    cause.operator === "strictEqual" &&
    "actual" in cause &&
    cause.actual === 1 &&
    "expected" in cause &&
    cause.expected === 2
  );
}

export function controlLine(event: TestEvent) {
  if (event.type === "test:interrupted") return "interrupted\n";
  if (event.type !== "test:pass" && event.type !== "test:fail") return "";
  const { name, nesting, skip, todo } = event.data;
  if (nesting !== 0 || skip !== undefined || todo !== undefined) return "unexpected test\n";
  if (event.type === "test:pass" && name === "passes") return "passes\n";
  if (
    event.type === "test:fail" &&
    name === "fails on purpose" &&
    deliberate(event.data.details.error.cause)
  ) {
    return "fails on purpose: 1 !== 2\n";
  }
  return "unexpected result\n";
}

export default async function* report(events: AsyncIterable<TestEvent>) {
  let lines = "";
  for await (const event of events) lines += controlLine(event);
  yield lines;
}

// Bun prints its test results on stderr and has no node:test reporter.
function bunControl(stderr: string) {
  const lines = stripVTControlCharacters(stderr)
    .split("\n")
    .map((line) => line.trim());
  const tests = lines.filter((line) => /^(?:\((?:pass|fail|skip|todo)\)|[✓✗]) /.test(line));
  return (
    tests.length === 2 &&
    /^(?:\(pass\)|✓) passes(?: \[[\d.]+ms\])?$/.test(tests[0] ?? "") &&
    /^(?:\(fail\)|✗) fails on purpose(?: \[[\d.]+ms\])?$/.test(tests[1] ?? "") &&
    lines.includes("actual: 1,") &&
    lines.includes("expected: 2,") &&
    lines.includes('code: "ERR_ASSERTION"') &&
    lines.includes('operator: "strictEqual",') &&
    lines.includes("1 pass") &&
    lines.includes("1 fail") &&
    !lines.some((line) => /^[1-9]\d* errors?$/.test(line))
  );
}

export function expected(result: Result, shouldPass: boolean, runner: "bun" | "node") {
  if (result.error !== undefined || result.signal !== null) return false;
  if (shouldPass) return result.status === 0;
  if (result.status !== 1) return false;
  return runner === "bun"
    ? bunControl(result.stderr)
    : result.stdout === "passes\nfails on purpose: 1 !== 2\n";
}
