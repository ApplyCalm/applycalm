// What a version check leaves when the app quits before the tool has answered.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

function isThere(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

void test("a quit while Pi is asked for its version leaves no folder behind", () => {
  const home = mkdtempSync(join(tmpdir(), "version-quit-"));
  const [bin, temp] = [join(home, "bin"), join(home, "temp")];
  const asked = JSON.stringify(join(home, "asked"));
  try {
    for (const folder of [bin, temp]) mkdirSync(folder);
    // This Pi never answers. It ends once the test has removed its files.
    const waits = `echo $$ > ${asked}.part && /bin/mv ${asked}.part ${asked}\nwhile [ -e ${asked} ]; do /bin/sleep 0.1; done`;
    writeFileSync(join(bin, "pi"), `#!/bin/sh\n${waits}\n`, { mode: 0o755 });
    const script = join(import.meta.dirname, "quits-in-check.ts");
    const env = { PATH: process.env["PATH"], TMPDIR: temp };
    const app = spawnSync(process.execPath, [script, home], {
      env,
      encoding: "utf8",
      timeout: 20_000,
    });
    assert.equal(app.status, 0, app.stderr);
    assert.deepEqual(readdirSync(temp), []);
    const pid = Number(readFileSync(join(home, "asked"), "utf8"));
    const limit = Date.now() + 10_000;
    while (isThere(pid)) assert.ok(Date.now() < limit, "Pi goes on after the app quit");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
