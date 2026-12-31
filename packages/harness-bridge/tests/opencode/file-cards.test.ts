import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileCard } from "../../src/opencode/file-cards.ts";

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
