import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { copyWithoutMarker, macVariables, packagesFor } from "../../scripts/start-installer.ts";

const NAMES = [
  "ApplyCalm-1.0.0-linux-amd64.deb",
  "ApplyCalm-1.0.0-linux-x86_64.AppImage",
  "ApplyCalm-1.0.0-mac-arm64.dmg",
  "ApplyCalm-1.0.0-mac-arm64.zip",
  "ApplyCalm-1.0.0-mac-x64.dmg",
  "ApplyCalm-1.0.0-mac-x64.zip",
  "ApplyCalm-1.0.0-windows-x64.exe",
];

void test("each kind of computer starts every package made for it", () => {
  assert.deepEqual(packagesFor({ platform: "darwin", arch: "x64" }, NAMES), [NAMES[4], NAMES[5]]);
  // A Mac with Apple silicon opens the Intel packages through Rosetta.
  assert.deepEqual(packagesFor({ platform: "darwin", arch: "arm64" }, NAMES), NAMES.slice(2, 6));
  assert.deepEqual(packagesFor({ platform: "win32", arch: "x64" }, NAMES), [NAMES[6]]);
  assert.deepEqual(packagesFor({ platform: "linux", arch: "x64" }, NAMES), [NAMES[0], NAMES[1]]);
});

void test("a missing package fails the check", () => {
  assert.throws(
    () => packagesFor({ platform: "linux", arch: "x64" }, NAMES.slice(1)),
    /ending in \.deb/,
  );
});

void test("an AppImage is copied without its marker, and nothing else in it changes", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-marker-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const [file, copy] = [join(folder, "a.AppImage"), join(folder, "copy")];
  const head = [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0];
  writeFileSync(file, Buffer.from([...head, 0x41, 0x49, 2, 9, 9]));
  copyWithoutMarker(file, copy);
  assert.deepEqual([...readFileSync(copy)], [...head, 0, 0, 0, 9, 9]);
  // Windows keeps no such mode, and starts no AppImage.
  if (process.platform !== "win32") assert.equal(statSync(copy).mode & 0o111, 0o111);
  writeFileSync(file, Buffer.from([...head, 0, 0, 0]));
  assert.throws(() => copyWithoutMarker(file, copy), /is no AppImage/);
});

void test("a packed Mac app starts with a home of its own and no variable of the person's", () => {
  assert.deepEqual(macVariables("/made-up/home"), {
    HOME: "/made-up/home",
    CFFIXED_USER_HOME: "/made-up/home",
    PATH: "/usr/bin:/bin",
    TMPDIR: tmpdir(),
  });
});
