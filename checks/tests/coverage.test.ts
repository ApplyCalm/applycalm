import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  findCoverageFaults,
  measure,
  raisedFloors,
  readFloors,
  readLines,
  reportsOf,
  reportsOfParts,
  requireReports,
  type Shares,
} from "../coverage.ts";

const RUNS = "packages/core/src/runs.ts";
const lcov = (file: string, lines: readonly [number, number][]): string =>
  [`SF:${file}`, ...lines.map(([line, hits]) => `DA:${line},${hits}`), "end_of_record"].join("\n");
const none: Shares = new Map();

void test("a line counts as run when either report ran it", () => {
  const first = lcov(RUNS, [
    [1, 0],
    [2, 3],
  ]);
  const second = lcov(RUNS, [
    [1, 1],
    [2, 0],
    [3, 0],
  ]);
  const lines = readLines([first, second]).get(RUNS);
  assert.deepEqual(
    [...(lines ?? [])],
    [
      [1, true],
      [2, true],
      [3, false],
    ],
  );
});

void test("a comment and a blank line count for nothing", () => {
  const text = "// Why.\n\nexport const a = 1;\nexport const b = 2;\n";
  const report = lcov(RUNS, [
    [1, 1],
    [2, 1],
    [3, 1],
    [4, 0],
  ]);
  assert.deepEqual([...measure([{ path: RUNS, text }], [report])], [["packages/core", 50]]);
});

void test("a line of code after a comment's marks in a string still counts", () => {
  const text = 'const accept = "*/*";\nexport const b = 2;\n/** Doc. */\n';
  const report = lcov(RUNS, [
    [1, 1],
    [2, 0],
  ]);
  assert.deepEqual([...measure([{ path: RUNS, text }], [report])], [["packages/core", 50]]);
});

void test("a file no test loads counts as missed, and one of types alone as nothing", () => {
  const loaded = { path: RUNS, text: "export const a = 1;\n" };
  const report = lcov(RUNS, [[1, 1]]);
  const share = (path: string, text: string) =>
    measure([loaded, { path, text }], [report]).get("packages/core");
  assert.equal(share("packages/core/src/new.ts", "export const b = 2;\n"), 50);
  assert.equal(share("packages/core/src/types.ts", "export interface B { b: 2 }\n"), 100);
  // A report can name a file and give none of its lines.
  const named = (path: string, text: string) =>
    measure([loaded, { path, text }], [report, lcov(path, [])]).get("packages/core");
  assert.equal(named("packages/core/src/new.ts", "export const b = 2;\n"), 50);
  assert.equal(named("packages/core/src/types.ts", "export interface B { b: 2 }\n"), 100);
});

void test("a screen, a test and a file that starts Electron are left to the end-to-end tests", () => {
  const files = [
    { path: "apps/desktop/src/renderer/App.tsx", text: "export const App = () => null;\n" },
    { path: "apps/desktop/tests/main/a.test.ts", text: "test();\n" },
    {
      path: "apps/desktop/src/main/main.ts",
      text: 'import { app } from "electron";\napp.quit();\n',
    },
  ];
  assert.deepEqual([...measure(files, [])], []);
  const types = {
    path: "apps/desktop/src/main/menu.ts",
    text: 'import type { Menu } from "electron";\nexport const a = 1;\n',
  };
  assert.deepEqual([...measure([types], [])], [["apps/desktop", 0]]);
});

void test("a share under its floor, a package with no floor and a floor that fell are faults", () => {
  const messages = (measured: Shares, floors: Shares, before = none) =>
    findCoverageFaults(measured, floors, before).map(({ file, message }) => `${file}: ${message}`);
  const floors = new Map([["packages/core", 98]]);
  assert.deepEqual(messages(new Map([["packages/core", 98]]), floors, floors), []);
  assert.deepEqual(messages(new Map([["packages/core", 97.9]]), floors), [
    "packages/core: Its tests run 97.9% of its lines, under the floor of 98%.",
  ]);
  assert.deepEqual(messages(new Map([["packages/new", 80]]), floors), [
    "checks/coverage-floors.json: It has no floor for packages/new.",
  ]);
  const before = new Map([["packages/core", 99]]);
  assert.deepEqual(messages(new Map([["packages/core", 98.5]]), floors, before), [
    "checks/coverage-floors.json: The floor of packages/core fell below 99.",
  ]);
  assert.equal(messages(none, none, before).length, 1);
});

void test("the floors are numbers by package", () => {
  assert.deepEqual([...readFloors('{ "packages/core": 98 }')], [["packages/core", 98]]);
  assert.throws(() => readFloors('{ "packages/core": "98" }'), /gives no number/);
});

void test("raising the floors keeps each one, also of a package with nothing left to measure", () => {
  const floors = new Map([
    ["packages/core", 98],
    ["packages/gone", 72],
    ["packages/ui", 40],
  ]);
  const measured = new Map([
    ["packages/core", 97.5],
    ["packages/ui", 63.9],
    ["packages/new", 80.2],
  ]);
  const raised = raisedFloors(measured, floors);
  assert.deepEqual(Object.fromEntries(raised), {
    "packages/core": 98,
    "packages/gone": 72,
    "packages/ui": 62,
    "packages/new": 79,
  });
  assert.deepEqual(findCoverageFaults(new Map(), raised, floors), []);
});

void test("a run that finds no tests to start leaves no folder behind", async () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-coverage-test-"));
  const { TMPDIR } = process.env;
  try {
    writeFileSync(join(root, "apps"), "A file where the folder should be.");
    process.env["TMPDIR"] = root;
    await assert.rejects(reportsOf(root), /ENOTDIR/);
    assert.deepEqual(readdirSync(root), ["apps"]);
  } finally {
    if (TMPDIR === undefined) delete process.env["TMPDIR"];
    else process.env["TMPDIR"] = TMPDIR;
    rmSync(root, { recursive: true, force: true });
  }
});

void test("the reports of several machines count only when every part left its own", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-coverage-parts-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const leave = (name: string) => {
    mkdirSync(join(folder, name, "bun-0"), { recursive: true });
    writeFileSync(join(folder, name, "bun-0", "lcov.info"), `SF:${name}`);
  };
  assert.throws(() => reportsOfParts(folder), /no part/);
  leave("1-of-3");
  leave("3-of-3");
  assert.throws(
    () => reportsOfParts(folder),
    /needs 1-of-3, 2-of-3, 3-of-3 and got 1-of-3, 3-of-3/,
  );
  mkdirSync(join(folder, "2-of-3"));
  assert.throws(() => reportsOfParts(folder), /2-of-3 left no report/);
  leave("2-of-3");
  // One suite of the part left a report that names no file.
  const other = join(folder, "2-of-3", "electron-0.info");
  for (const nothing of ["", "TN:unit\n"]) {
    writeFileSync(other, nothing);
    assert.throws(() => reportsOfParts(folder), /2-of-3 left no report/);
  }
  rmSync(other);
  assert.deepEqual(reportsOfParts(folder).toSorted(), ["SF:1-of-3", "SF:2-of-3", "SF:3-of-3"]);
  leave("2-of-4");
  assert.throws(() => reportsOfParts(folder), /2-of-4/);
});

void test("a suite that passed and left no report is a fault", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-coverage-report-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const [core, empty] = [join(folder, "core.info"), join(folder, "empty.info")];
  writeFileSync(core, lcov(RUNS, [[1, 1]]));
  writeFileSync(empty, "");
  requireReports([{ name: "core", report: core }]);
  assert.throws(
    () =>
      requireReports([
        { name: "core", report: core },
        { name: "ui", report: join(folder, "gone.info") },
        { name: "desktop", report: empty },
      ]),
    /ui, desktop left no report/,
  );
});
