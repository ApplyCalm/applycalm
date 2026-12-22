// The data folder and the workspace hold the person's settings, sign-ins, runs, CVs and
// applications, so only they may open them (Next 66). A folder's mode guards every file in it.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { keepPrivate, NotPrivate } from "../../src/main/private-folder.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-private-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const modeOf = (path: string) => statSync(path).mode & 0o777;

void test("a new folder is the person's alone under a umask that lets others read", () => {
  const made = join(folder, "new", "data");
  const umask = process.umask(0o022);
  try {
    keepPrivate(made);
  } finally {
    process.umask(umask);
  }
  assert.equal(modeOf(made), keptMode(0o700));
});

void test("a folder others could open is made the person's alone", () => {
  const made = join(folder, "open");
  mkdirSync(made);
  chmodSync(made, 0o755);
  keepPrivate(made);
  assert.equal(modeOf(made), keptMode(0o700));
});

void test("a folder that cannot be made fails as not made, with its path and the system's error", () => {
  const file = join(folder, "a-file");
  writeFileSync(file, "");
  // No folder can be made under a file.
  const under = join(file, "data");
  assert.throws(
    () => keepPrivate(under),
    (failure) =>
      failure instanceof NotPrivate &&
      failure.folder === under &&
      !failure.made &&
      failure.cause instanceof Error &&
      failure.cause.message.includes("ENOTDIR"),
  );
});
