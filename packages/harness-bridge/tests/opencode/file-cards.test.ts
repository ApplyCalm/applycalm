import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileCard, isUnclear, placeOf } from "../../src/opencode/file-cards.ts";

const unclear = (platform: NodeJS.Platform, paths: readonly string[]) =>
  paths.filter((path) => isUnclear(path, platform));

void test("a path that can lead elsewhere than it seems is told apart on each system", () => {
  const elsewhere = ["studio:/work/a.txt", "local:~/a.txt", "studio:a.txt"];
  // No disk, OpenCode's own name for one, and a path Windows signs in to another computer for.
  const windows = ["D:a.txt", String.raw`\Users\a.txt`, "/c/a.txt", String.raw`\\studio\a.txt`];
  const fine = ["a.txt", "folder/a.txt", "~/a.txt", "../a.txt"];
  const disk = ["C:/Users/a.txt", String.raw`C:\Users\a.txt`, String.raw`~\a.txt`];
  assert.deepEqual(unclear("win32", [...elsewhere, ...windows, ...fine, ...disk]), [
    ...elsewhere,
    ...windows,
  ]);
  const posix = ["/home/a.txt", "/c/a:b.txt"];
  // OpenCode reads `~` before a backslash as the home on Windows alone.
  const odd = [...elsewhere, String.raw`~\a.txt`];
  assert.deepEqual(unclear("linux", [...odd, ...fine, ...posix]), odd);
});

void test("a path from the home leads to no known place while that home is no full path", () => {
  const cwd = join("/made-up", "run");
  for (const home of ["", "made-up"])
    for (const path of ["~", "~/a.txt"]) assert.equal(placeOf(path, { cwd, home }), undefined);
  assert.equal(placeOf("~/a.txt", { home: "/made-up" }), join("/made-up", "a.txt"));
  assert.equal(placeOf("~", { home: "/made-up" }), join("/made-up"));
});

void test("a pipe, a folder and a file too long to read get no card, and nothing waits", () => {
  const cwd = mkdtempSync(join(tmpdir(), "applycalm-cards-"));
  try {
    mkdirSync(join(cwd, "folder"));
    writeFileSync(join(cwd, "long.txt"), "a".repeat(1_000_001));
    writeFileSync(join(cwd, "short.txt"), "old\n");
    // Windows has no pipe in a folder.
    const pipes = process.platform === "win32" ? [] : ["pipe"];
    for (const pipe of pipes) execFileSync("mkfifo", [join(cwd, pipe)]);
    const cardOf = (path: string) =>
      fileCard(
        { toolCallId: "1", name: "write", rawInput: { path, content: "new\n" } },
        { cwd, home: cwd },
      );
    for (const path of ["folder", "long.txt", ...pipes])
      assert.equal(typeof cardOf(path), "string", path);
    assert.equal(typeof cardOf("short.txt"), "object");
    assert.equal(typeof cardOf("not-there.txt"), "object");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
