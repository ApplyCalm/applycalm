// The guard's decision code is run in full by the guard's own tests: every line and every function
// (ENGINEERING §3.2). Bun measures it and writes LCOV, which this reads.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Finding } from "./lib.ts";

export const GUARD = "packages/browser-engine/src/guard/";
const GUARD_TESTS = "./packages/browser-engine/tests/guard";

/** Each file of `lcov`, with its record's fields, such as `LF`, the lines found. */
function readLcov(lcov: string): Map<string, Map<string, string>> {
  const records = lcov.split("end_of_record").map(
    (record) =>
      new Map(
        record
          .split("\n")
          .filter((line) => line.includes(":"))
          .map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)]),
      ),
  );
  return new Map(
    records.map((fields): [string, Map<string, string>] => [fields.get("SF") ?? "", fields]),
  );
}

/** "hit of found" of `what` in `fields`, or nothing when every one was hit. */
function missed(fields: Map<string, string>, what: "functions" | "lines"): string[] {
  const [found, hit] = what === "functions" ? ["FNF", "FNH"] : ["LF", "LH"];
  const of = (key: string) => Number(fields.get(key) ?? "0");
  return of(hit) < of(found)
    ? [`The guard's tests run ${of(hit)} of its ${of(found)} ${what}.`]
    : [];
}

const fault = (file: string, message: string): Finding => ({
  check: "guard-coverage",
  file,
  message,
  fix: "Add a test under packages/browser-engine/tests/guard that runs it, or remove the code no test needs.",
});

/** The faults of `files`, the guard's files, in `lcov`, the coverage of the guard's tests. */
export function findGuardCoverageFaults(files: readonly string[], lcov: string): Finding[] {
  const covered = readLcov(lcov);
  return files.flatMap((file) => {
    const fields = covered.get(file);
    if (fields === undefined) return [fault(file, "No test of the guard loads it.")];
    return [...missed(fields, "functions"), ...missed(fields, "lines")].map((message) =>
      fault(file, message),
    );
  });
}

/** Runs the guard's tests with coverage, and gives Bun's LCOV of them. */
export function guardLcov(): string {
  const folder = mkdtempSync(join(tmpdir(), "guard-coverage-"));
  try {
    const run = spawnSync(
      "bun",
      ["test", "--coverage", "--coverage-reporter=lcov", `--coverage-dir=${folder}`, GUARD_TESTS],
      { encoding: "utf8" },
    );
    if (run.status !== 0) throw new Error(`The guard's tests failed:\n${run.stdout}${run.stderr}`);
    return readFileSync(join(folder, "lcov.info"), "utf8");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
