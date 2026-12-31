import type { SpawnSyncReturns } from "node:child_process";
import type { TestEvent } from "node:test/reporters";
import { stripVTControlCharacters } from "node:util";

type Result = Pick<SpawnSyncReturns<string>, "error" | "status" | "signal" | "stdout" | "stderr">;

export function bunTestEnv(file: string, env: NodeJS.ProcessEnv) {
  if (file !== "failing-test.ts") return env;
  // Bun hides passing tests when it detects an agent. This child needs both names.
  const child = { ...env };
  for (const key of ["AGENT", "CLAUDECODE", "REPL_ID"]) delete child[key];
  return child;
}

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
  if (
    event.data.details.type !== "test" ||
    nesting !== 0 ||
    skip !== undefined ||
    todo !== undefined
  ) {
    return "unexpected test\n";
  }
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
    .map((line) => line.trim().replace(/ \[\d+(?:\.\d+)?m?s\]$/, ""));
  const tests = lines.filter((line) => /^(?:\((?:pass|fail|skip|todo)\)|[✓✗]) /.test(line));
  const [pass, fail] = tests;
  if (tests.length !== 2) return false;
  if (pass !== "(pass) passes" && pass !== "✓ passes") return false;
  if (fail !== "(fail) fails on purpose" && fail !== "✗ fails on purpose") return false;

  const failure = lines.slice(lines.indexOf(pass) + 1, lines.indexOf(fail));
  const fields = failure.filter((line) =>
    /^(?:\w*[Ee]rror|generatedMessage|actual|expected|operator|code):/.test(line),
  );
  const summary = lines.slice(lines.indexOf(fail) + 1);
  return (
    fields.length === 6 &&
    fields[0]?.startsWith("AssertionError:") === true &&
    fields.includes("generatedMessage: true,") &&
    fields.includes("actual: 1,") &&
    fields.includes("expected: 2,") &&
    fields.includes('code: "ERR_ASSERTION"') &&
    fields.includes('operator: "strictEqual",') &&
    summary.includes("1 pass") &&
    summary.includes("1 fail") &&
    summary.includes("Ran 2 tests across 1 file.") &&
    !summary.some((line) => /^[1-9]\d* (?:errors?|skip|todo)$/.test(line))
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
