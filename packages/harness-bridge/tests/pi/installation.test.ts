import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { plantPi } from "./installation.ts";

await test("the test Pi launcher keeps executable and checkout paths out of the shell script", () => {
  const folder = mkdtempSync(join(tmpdir(), "Pi $workspace "));
  try {
    const program = plantPi(folder);
    const version = execFileSync(program, ["--version"], { encoding: "utf8", env: {} });
    assert.equal(version.trim(), "1.10.0");
    const script = readFileSync(program, "utf8");
    assert.ok(!script.includes(process.execPath));
    assert.ok(!script.includes(import.meta.dirname));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
