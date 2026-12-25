// What the app keeps for the agents outside it, in a real data folder (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { inspect } from "node:util";
import { backupDatabase } from "@applycalm/core/storage";
import { Redacted } from "effect";
import { keepIn, keptIn, marksOf, newKept, OUTSIDE_FILE } from "../../src/main/outside-file.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const root = testFolder("outside-file");
const newData = () => mkdtempSync(join(root, "data-"));
// Made-up data only (AGENTS.md, rule 8).
const GRID = { company: "Harbor Grid", role: "Designer" };

void test("the key is kept for the person alone and shows in no error or log line", async () => {
  const data = newData();
  assert.equal(await keptIn(data), undefined);
  const kept = newKept();
  const key = Redacted.value(kept.key);
  assert.match(key, /^[\w-]{43}$/);
  assert.notEqual(Redacted.value(newKept().key), key);
  const proposals = [{ proposal: 1, ...marksOf(kept.key, GRID), refused: true as const }];
  await keepIn(data, { ...kept, next: 2, proposals });
  const read = await keptIn(data);
  assert.ok(read !== undefined);
  assert.equal(Redacted.value(read.key), key);
  assert.deepEqual([read.next, read.proposals], [2, proposals]);
  assert.ok(!inspect(read, { depth: 9 }).includes(key));
  assert.deepEqual(readdirSync(data), [OUTSIDE_FILE]);
  if (process.platform !== "win32")
    assert.equal(statSync(join(data, OUTSIDE_FILE)).mode & 0o777, 0o600);
});

void test("a damaged file is said so without the key in it, and stays as it was", async () => {
  const data = newData();
  const { key } = newKept();
  const damaged = `{"key":"${Redacted.value(key)}","next":`;
  writeFileSync(join(data, OUTSIDE_FILE), damaged);
  await assert.rejects(keptIn(data), (error) => {
    assert.match(inspect(error), /does not hold what ApplyCalm keeps/);
    assert.ok(!inspect(error).includes(Redacted.value(key)));
    return true;
  });
  assert.equal(readFileSync(join(data, OUTSIDE_FILE), "utf8"), damaged);
});

void test("the marks tell a job again in any letters and name none", () => {
  const { key } = newKept();
  const link = "https://harbor-grid.example/jobs/7";
  const marks = marksOf(key, { ...GRID, link });
  assert.equal(marksOf(key, { company: "HARBOR  grid ", role: "designer" }).names, marks.names);
  assert.notEqual(marksOf(key, { ...GRID, role: "Engineer" }).names, marks.names);
  const arabic = { company: "شبكة الميناء", role: "مصممة" };
  assert.notEqual(marksOf(key, arabic).names, marksOf(key, { ...arabic, role: "مهندسة" }).names);
  assert.notEqual(marksOf(newKept().key, GRID).names, marks.names);
  assert.doesNotMatch(JSON.stringify(marks), /harbor|designer|jobs/i);
});

void test("an exported workspace holds neither the key nor its file", async () => {
  const data = newData();
  const kept = newKept();
  await keepIn(data, kept);
  const workspace = openWorkspace(join(data, "workspace"));
  const copy = await exportWorkspace(join(data, "workspace"), mkdtempSync(join(root, "place-")), {
    backupDb: (target) => workspace(backupDatabase(target)),
  });
  const files = readdirSync(copy, { recursive: true, withFileTypes: true }).filter((each) =>
    each.isFile(),
  );
  assert.ok(files.length > 0);
  for (const { parentPath, name } of files) {
    assert.notEqual(name, OUTSIDE_FILE);
    assert.ok(!readFileSync(join(parentPath, name)).includes(Redacted.value(kept.key)));
  }
});
