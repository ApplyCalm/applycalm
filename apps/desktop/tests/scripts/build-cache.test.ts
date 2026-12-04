import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { canReuseTestApp, syncTestApp } from "../../scripts/build-cache.ts";

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "applycalm-build-cache-"));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

void test("canReuseTestApp is true only when stamp matches and resources/app exists", () => {
  withTempDir((dir) => {
    const stamp = join(dir, ".electron-stamp");
    const appDir = join(dir, "ApplyCalm.app", "Contents", "Resources", "app");
    assert.equal(canReuseTestApp(stamp, "45.4.1|0.0.1|arm64", appDir), false);
    mkdirSync(appDir, { recursive: true });
    writeFileSync(stamp, "45.4.0|0.0.1|arm64");
    assert.equal(canReuseTestApp(stamp, "45.4.1|0.0.1|arm64", appDir), false);
    writeFileSync(stamp, "45.4.1|0.0.1|arm64");
    assert.equal(canReuseTestApp(stamp, "45.4.1|0.0.1|arm64", appDir), true);
  });
});

void test("syncTestApp replaces resources/app with staged output and removes stale files", () => {
  withTempDir((dir) => {
    const stage = join(dir, "stage");
    const appDir = join(dir, "resources-app");
    mkdirSync(stage, { recursive: true });
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, "stale.js"), "old");
    writeFileSync(join(stage, "main.js"), "fresh");
    syncTestApp(stage, appDir);
    assert.equal(existsSync(join(appDir, "stale.js")), false);
    assert.equal(readFileSync(join(appDir, "main.js"), "utf8"), "fresh");
  });
});
