import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { canReuseTestApp, stampOf, syncTestApp } from "../../scripts/build-cache.ts";

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "applycalm-build-cache-"));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

void test("stampOf changes when packaging config such as fuses or Info.plist changes", () => {
  const base = { electronVersion: "45.4.1", fuses: { runAsNode: false }, lsui: true };
  const changed = { electronVersion: "45.4.1", fuses: { runAsNode: true }, lsui: true };
  assert.notEqual(stampOf(base), stampOf(changed));
  assert.equal(stampOf(base), stampOf({ ...base }));
});

void test("canReuseTestApp is true only when stamp matches and resources/app exists", () => {
  withTempDir((dir) => {
    const stamp = join(dir, ".electron-stamp");
    const appDir = join(dir, "ApplyCalm.app", "Contents", "Resources", "app");
    assert.equal(canReuseTestApp(stamp, "abc", appDir), false);
    mkdirSync(appDir, { recursive: true });
    writeFileSync(stamp, "old");
    assert.equal(canReuseTestApp(stamp, "abc", appDir), false);
    writeFileSync(stamp, "abc");
    assert.equal(canReuseTestApp(stamp, "abc", appDir), true);
  });
});

void test("syncTestApp atomically swaps resources/app and invalidates stamp if copy fails", () => {
  withTempDir((dir) => {
    const stage = join(dir, "stage");
    const appDir = join(dir, "resources-app");
    const stampFile = join(dir, ".electron-stamp");
    mkdirSync(stage, { recursive: true });
    mkdirSync(appDir, { recursive: true });
    writeFileSync(stampFile, "v1");
    writeFileSync(join(appDir, "stale.js"), "old");
    writeFileSync(join(stage, "main.js"), "fresh");
    syncTestApp(stage, appDir, stampFile, "v1");
    assert.equal(existsSync(join(appDir, "stale.js")), false);
    assert.equal(readFileSync(join(appDir, "main.js"), "utf8"), "fresh");
    assert.equal(canReuseTestApp(stampFile, "v1", appDir), true);

    assert.throws(() => syncTestApp(join(dir, "missing"), appDir, stampFile, "v1"));
    assert.equal(canReuseTestApp(stampFile, "v1", appDir), false);
  });
});
