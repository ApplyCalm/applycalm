// What a version check leaves when the app quits before the tool has answered.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

void test("a quit while Pi is asked for its version leaves no folder behind", () => {
  const home = mkdtempSync(join(tmpdir(), "version-quit-"));
  const [bin, temp] = [join(home, "bin"), join(home, "temp")];
  const asked = JSON.stringify(join(home, "asked"));
  try {
    for (const folder of [bin, temp]) mkdirSync(folder);
    // This Pi never answers. It ends once the test has removed its files.
    const waits = `: > ${asked}\nwhile [ -e ${asked} ]; do sleep 0.1; done`;
    writeFileSync(join(bin, "pi"), `#!/bin/sh\n${waits}\n`, { mode: 0o755 });
    const script = join(import.meta.dirname, "quits-in-check.ts");
    const env = { PATH: process.env["PATH"], TMPDIR: temp };
    const app = spawnSync(process.execPath, [script, home], { env, encoding: "utf8" });
    assert.equal(app.status, 0, app.stderr);
    assert.deepEqual(readdirSync(temp), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
