// ENGINEERING §3.2: the share of each package's lines its unit tests run never falls below the floor
// in checks/coverage-floors.json, and the floor only rises. Bun's suites and those on Electron's
// Node each write LCOV, and a line either of them runs counts as run.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { blankComments } from "./lexer.ts";
import { git, printFindings, repositoryFiles, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";
import { filesIn, findBunUnitFiles, planShards, shardArgs } from "./run-bun-unit.ts";
import {
  electronTasks,
  readPart,
  report as showTimes,
  runInOwnTemp,
  type Part,
  type Task,
} from "./run-parallel.ts";

const FLOORS = "checks/coverage-floors.json";

/** Each file's lines, by number, with whether a test ran it. */
type Lines = Map<string, Map<number, boolean>>;

/** Joins several LCOV reports: a line counts as run when any of them ran it. */
export function readLines(reports: readonly string[]): Lines {
  const files: Lines = new Map();
  for (const report of reports) {
    let lines = new Map<number, boolean>();
    for (const row of report.split("\n")) {
      if (row.startsWith("SF:")) {
        lines = files.get(row.slice(3)) ?? new Map<number, boolean>();
        files.set(row.slice(3), lines);
      }
      const [, line, hits] = /^DA:(\d+),(\d+)/.exec(row) ?? [];
      if (line === undefined) continue;
      lines.set(Number(line), lines.get(Number(line)) === true || Number(hits) > 0);
    }
  }
  return files;
}

const written = (text: string): boolean[] => text.split("\n").map((line) => line.trim() !== "");

/** A screen is run by the end-to-end journeys, and no unit suite can load a file of Electron's. */
const isMeasured = (file: TextFile): boolean =>
  /^(?:apps|packages)\/[^/]+\/src\/.*(?<!\.d)\.ts$/.test(file.path) &&
  !/^import (?!type\b)[^;]*? from "electron";/m.test(file.text);

/** How many lines of code `file` has, and how many of them a test ran. */
function countOf(file: TextFile, lines: ReadonlyMap<number, boolean> | undefined) {
  if (lines === undefined || lines.size === 0) {
    // No test loads it, or a report names it and gives none of its lines, so every line that is left once the types are gone counts as missed.
    const code = new Bun.Transpiler({ loader: "ts" }).transformSync(file.text);
    return { found: written(code).filter(Boolean).length, run: 0 };
  }
  // Node counts a blank line and a comment as run, and Bun leaves them out.
  const code = written(blankComments(file.text));
  const counted = [...lines].filter(([line]) => code[line - 1] === true);
  return { found: counted.length, run: counted.filter(([, ran]) => ran).length };
}

/** The share of each package's lines its tests run, from 0 to 100, to one decimal rounded down. */
export function measure(files: readonly TextFile[], reports: readonly string[]) {
  const lines = readLines(reports);
  const totals = new Map<string, { found: number; run: number }>();
  for (const file of files.filter(isMeasured)) {
    const name = file.path.split("/").slice(0, 2).join("/");
    const total = totals.get(name) ?? { found: 0, run: 0 };
    const { found, run } = countOf(file, lines.get(file.path));
    totals.set(name, { found: total.found + found, run: total.run + run });
  }
  return new Map(
    [...totals]
      .filter(([, { found }]) => found > 0)
      .map(([name, { found, run }]) => [name, Math.floor((run * 1000) / found) / 10]),
  );
}

export type Shares = ReadonlyMap<string, number>;

export function readFloors(text: string): Shares {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null) throw new Error(`${FLOORS} holds no object`);
  return new Map(
    Object.entries(value).map(([name, floor]: [string, unknown]) => {
      if (typeof floor !== "number") throw new Error(`${FLOORS} gives no number for ${name}`);
      return [name, floor];
    }),
  );
}

const fault = (file: string, message: string, fix: string): Finding => ({
  check: "coverage",
  file,
  message,
  fix,
});

/** The faults of `measured` against `floors`, and of `floors` against `before`, the earlier ones. */
export function findCoverageFaults(measured: Shares, floors: Shares, before: Shares): Finding[] {
  const fallen = [...before].filter(([name, floor]) => (floors.get(name) ?? 0) < floor);
  return [
    ...fallen.map(([name, floor]) =>
      fault(
        FLOORS,
        `The floor of ${name} fell below ${floor}.`,
        "Put it back. A floor only rises.",
      ),
    ),
    ...[...measured].flatMap(([name, share]) => {
      const floor = floors.get(name);
      if (floor === undefined) {
        return [
          fault(FLOORS, `It has no floor for ${name}.`, `Add "${name}": ${Math.floor(share)}.`),
        ];
      }
      if (share >= floor) return [];
      const message = `Its tests run ${share}% of its lines, under the floor of ${floor}%.`;
      return [fault(name, message, "Add tests for the code that has none.")];
    }),
  ];
}

/** `floors` with those the tests run past raised, and none lost whose package measures no more. */
export function raisedFloors(measured: Shares, floors: Shares): Shares {
  // A point under this Mac's share, since a few tests run on macOS alone and CI runs on Linux.
  const raised = [...measured].map(([name, share]): [string, number] => [
    name,
    Math.max(floors.get(name) ?? 0, Math.floor(share) - 1),
  ]);
  return new Map([...floors, ...raised]);
}

interface Measured {
  readonly name: string;
  /** The LCOV file this suite leaves. */
  readonly report: string;
}

const namesFiles = (report: string): boolean => report.includes("SF:");
const isEmpty = (report: string): boolean =>
  !existsSync(report) || !namesFiles(readFileSync(report, "utf8"));

/** Fails when a suite that passed left no report, since its lines would count as run by no test. */
export function requireReports(suites: readonly Measured[]): void {
  const without = suites.filter(({ report: path }) => isEmpty(path)).map(({ name }) => name);
  if (without.length > 0) throw new Error(`${without.join(", ")} left no report of its coverage.`);
}

/** Runs `part` of the unit suites with coverage, and leaves their reports in `folder`. */
async function writeReports(root: string, folder: string, part: Part): Promise<void> {
  const files = findBunUnitFiles(root, false).filter((file) => !file.startsWith("checks/"));
  const bun = planShards(filesIn(files, part), 4).map((shard, index) => {
    const [test = "test", ...rest] = shardArgs(shard);
    const left = join(folder, `bun-${index}`);
    const out = `--coverage-dir=${left}`;
    // Counting lines slows a test, and `bun run test` holds the 5 s limit already.
    const args = [test, "--timeout=30000", "--coverage", "--coverage-reporter=lcov", out, ...rest];
    return { name: `bun ${index}`, command: "bun", args, report: join(left, "lcov.info") };
  });
  const electron = electronTasks(part).map((suite, index) => {
    const left = join(folder, `electron-${index}.info`);
    const args = [
      ...suite.args,
      `--import=${pathToFileURL(join(root, "checks/no-child-coverage.ts")).href}`,
      "--experimental-test-coverage",
      "--test-coverage-include=*/*/src/**",
      "--test-reporter=spec",
      "--test-reporter-destination=stdout",
      "--test-reporter=lcov",
      `--test-reporter-destination=${left}`,
    ];
    return { ...suite, args, report: left };
  });
  const suites: (Task & Measured)[] = [...bun, ...electron];
  const results = await runInOwnTemp(suites);
  const failed = results.filter(({ code }) => code !== 0);
  if (failed.length > 0) {
    throw new Error(failed.map(({ name, output }) => `${name} failed:\n${output}`).join("\n"));
  }
  requireReports(suites);
  showTimes(results);
}

const reportsIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".info"))
    .map((name) => readFileSync(join(folder, name), "utf8"));

/** The folder a part leaves its reports in, so that one that is missing shows. */
const folderOf = ({ index, of }: Part): string => `${index}-of-${of}`;

/** The reports that every part of one run left in `folder`, and fails when one is missing. */
export function reportsOfParts(folder: string): string[] {
  // Linux lists them in no fixed order.
  const left = readdirSync(folder).toSorted();
  const of = Number(/^\d+-of-(\d+)$/.exec(left[0] ?? "")?.[1] ?? 0);
  if (of === 0) throw new Error(`${folder} holds no part of the coverage.`);
  const parts = Array.from({ length: of }, (_, at) => folderOf({ index: at + 1, of }));
  const wrong = [
    ...parts.filter((part) => !left.includes(part)),
    ...left.filter((part) => !parts.includes(part)),
  ];
  if (wrong.length > 0)
    throw new Error(
      `The coverage needs ${parts.join(", ")} and got ${left.join(", ")}. Run every job of the check again.`,
    );
  return parts.flatMap((part) => {
    const reports = reportsIn(join(folder, part));
    if (reports.length === 0 || !reports.every(namesFiles))
      throw new Error(`${part} left no report of its coverage.`);
    return reports;
  });
}

/** Runs every unit suite with coverage, and answers their reports. */
export async function reportsOf(root: string): Promise<string[]> {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-coverage-"));
  try {
    await writeReports(root, folder, readPart("1/1"));
    return reportsIn(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The floors this work started from on `main`, which can rise there meanwhile, or none. */
function earlierFloors(): Shares {
  const start = git(["merge-base", "origin/main", "HEAD"]).trim();
  const listed = git(["ls-tree", "--name-only", start, "--", FLOORS]);
  return listed === "" ? new Map() : readFloors(git(["show", `${start}:${FLOORS}`]));
}

const option = (name: string): string | undefined =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

async function main(): Promise<void> {
  // On GitHub several machines run a part each with `--out`, and one judges what they left, `--from`.
  const out = option("out");
  if (out !== undefined) {
    const part = readPart(option("part") ?? "1/1");
    // It has to be new, so that no report was there before.
    const folder = join(resolve(out), folderOf(part));
    mkdirSync(resolve(out), { recursive: true });
    mkdirSync(folder);
    await writeReports(process.cwd(), folder, part);
    return;
  }
  const from = option("from");
  const files = repositoryFiles().filter((path) => path.endsWith(".ts") && existsSync(path));
  const texts = files.map((path) => ({ path, text: readFileSync(path, "utf8") }));
  const reports = from === undefined ? await reportsOf(process.cwd()) : reportsOfParts(from);
  const measured = measure(texts, reports);
  for (const [name, share] of measured) console.log(`${name}: ${share}%`);
  const floors = readFloors(readFileSync(FLOORS, "utf8"));
  if (process.argv.includes("--raise")) {
    const raised = Object.fromEntries(raisedFloors(measured, floors));
    writeFileSync(FLOORS, `${JSON.stringify(raised, null, 2)}\n`);
    return;
  }
  const findings = findCoverageFaults(measured, floors, earlierFloors());
  printFindings(findings);
  process.exitCode = findings.length > 0 ? 1 : 0;
}

if (import.meta.main) await main();
