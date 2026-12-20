import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { signInLocked } from "../../src/main/sign-in-file.ts";
import { longFolder } from "../long-folder.ts";

const PAST = new Date("2026-01-01T00:00:00Z");

function codexFolder() {
  return mkdtempSync(join(tmpdir(), "sign-in-file-"));
}

void test("a Codex folder with no sign-in file has none locked", async () => {
  const home = codexFolder();
  try {
    assert.equal(await signInLocked(home), false);
  } finally {
    rmSync(home, { recursive: true });
  }
});

void test("a sign-in file the person can read and change is not locked, and the check leaves it", async () => {
  const home = codexFolder();
  const file = join(home, "auth.json");
  writeFileSync(file, "{}", { mode: 0o600 });
  utimesSync(file, PAST, PAST);
  try {
    assert.equal(await signInLocked(home), false);
    assert.equal(readFileSync(file, "utf8"), "{}");
    assert.equal(statSync(file).mtime.getTime(), PAST.getTime());
  } finally {
    rmSync(home, { recursive: true });
  }
});

// Mode 000 stands in for a file root owns after `sudo codex login`: the person can't open either.
void test("a sign-in file the person can't open or can't change is locked", async () => {
  for (const mode of [0o000, 0o400]) {
    const home = codexFolder();
    const file = join(home, "auth.json");
    writeFileSync(file, "{}");
    chmodSync(file, mode);
    try {
      assert.equal(await signInLocked(home), true, mode.toString(8));
    } finally {
      chmodSync(file, 0o600);
      rmSync(home, { recursive: true });
    }
  }
});

// A full table of open files, say, would come and go, and the file may well be the person's own.
void test("a failure that says nothing of who may open the file rises", async () => {
  // The real path, as macOS counts `/var` as `/private/var` against the limit.
  const parent = realpathSync(codexFolder());
  const home = join(longFolder(parent), "g".repeat(12));
  mkdirSync(home);
  try {
    await assert.rejects(signInLocked(home), { code: "ENAMETOOLONG" });
  } finally {
    rmSync(parent, { recursive: true });
  }
});

void test("a folder in the sign-in file's place is locked, as Codex can't read it either", async () => {
  const home = codexFolder();
  mkdirSync(join(home, "auth.json"));
  try {
    assert.equal(await signInLocked(home), true);
  } finally {
    rmSync(home, { recursive: true });
  }
});
