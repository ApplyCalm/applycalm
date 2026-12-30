import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const RUNNER = join(import.meta.dirname, "fixtures", "run-electron.ts");
const CHILD = join(import.meta.dirname, "fixtures", "electron-child.ts");

function ranBy(electron: string, args: readonly string[]): { code: number | null; said: string } {
  const result = spawnSync(process.execPath, [RUNNER, electron, ...args], { encoding: "utf8" });
  if (result.error !== undefined) throw result.error;
  return { code: result.status, said: result.stderr };
}

void test("a run that a signal ended names the signal and fails", () => {
  const { code, said } = ranBy(CHILD, []);
  assert.equal(code, 1);
  assert.match(said, /was ended by SIGKILL/);
});

void test("a program that never started says why and fails", (t) => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-electron-tests-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { code, said } = ranBy(join(root, "missing"), []);
  assert.notEqual(code, 0);
  assert.match(said, /ENOENT/);
});

void test("a file without execute permission says why it could not start", (t) => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-electron-tests-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "blocked");
  writeFileSync(file, "", { mode: 0o600 });
  const { code, said } = ranBy(file, []);
  assert.notEqual(code, 0);
  assert.match(said, /EACCES/);
});

void test("a program that really exits with 127 keeps that code without a startup error", () => {
  assert.deepEqual(ranBy(CHILD, ["--exit-127"]), { code: 127, said: "" });
});

void test("any other run keeps its own exit code and gets the arguments", () => {
  assert.deepEqual(ranBy(CHILD, ["--flag", "a.test.ts"]), { code: 7, said: "" });
});
