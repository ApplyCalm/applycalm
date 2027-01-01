import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { clearOldRuns } from "../../scripts/e2e.ts";
import { tempFolder } from "../temp-folder.ts";
import { runFolders } from "./run-folders.ts";

for (const code of [0, 1]) {
  void test(`a ${code === 0 ? "passing" : "failed"} run with a reused process number keeps the earlier evidence until cleanup`, () => {
    const runs = tempFolder("reused-run");
    const ended = spawnSync(process.execPath, ["--version"]);
    assert.equal(ended.status, 0);
    assert.ok(ended.pid > 0);
    const name = `run-${ended.pid}`;
    const home = join(runs, name);
    const old = join(home, "data");
    mkdirSync(old, { recursive: true });
    writeFileSync(join(old, "errors.log"), "old log");
    writeFileSync(`${old}-closed-1.txt`, "old picture");
    mkdirSync(`${home}-2`);
    mkdirSync(join(runs, "shots"));

    const run = runFolders(runs, ended.pid);
    const data = run.freshFolder("data");
    assert.deepEqual(readdirSync(data), []);
    writeFileSync(join(data, "errors.log"), "new log");
    writeFileSync(`${data}-closed-1.txt`, "new picture");
    run.finish(code);

    assert.equal(readFileSync(join(old, "errors.log"), "utf8"), "old log");
    assert.equal(readFileSync(`${old}-closed-1.txt`, "utf8"), "old picture");
    if (code === 0) assert.equal(existsSync(dirname(data)), false);
    else {
      assert.equal(readFileSync(join(data, "errors.log"), "utf8"), "new log");
      assert.equal(readFileSync(`${data}-closed-1.txt`, "utf8"), "new picture");
    }
    assert.deepEqual(clearOldRuns(runs), [name]);
    assert.deepEqual(readdirSync(runs).toSorted(), [`${name}-2`, "shots"]);
    assert.equal(dirname(dirname(data)), home);
  });
}

void test("the folder of pictures is empty for each run that takes it", () => {
  const runs = tempFolder("old-shots");
  const name = "shots";
  const shots = join(runs, name);
  mkdirSync(shots);
  writeFileSync(join(shots, "old.png"), "old");
  assert.equal(runFolders(runs, process.pid).freshFolder(name), shots);
  assert.deepEqual(readdirSync(shots), []);
});

void test("a link in place of the process folder leaves its target alone", () => {
  const runs = tempFolder("linked-run");
  const target = tempFolder("earlier-run");
  writeFileSync(join(target, "errors.log"), "old log");
  symlinkSync(target, join(runs, `run-${process.pid}`), "junction");
  const run = runFolders(runs, process.pid);
  assert.throws(() => run.freshFolder("data"), /directory/);
  run.finish(0);
  assert.deepEqual(readdirSync(target), ["errors.log"]);
});

void test("a passing file removes the process folder it created", () => {
  const runs = tempFolder("new-run");
  const run = runFolders(runs, process.pid);
  const first = run.freshFolder("data");
  assert.equal(dirname(first), join(runs, `run-${process.pid}`));
  run.finish(0);
  assert.deepEqual(readdirSync(runs), []);
});
