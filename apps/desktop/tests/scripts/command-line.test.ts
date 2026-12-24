// The script beside the packed app, run by a real shell against a stand-in for the app's program.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { writeCommand } from "../../scripts/command-line.ts";
import { commandIn } from "../../src/main/command/words.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-command-"));
after(() => rmSync(folder, { recursive: true, force: true }));

const SYSTEMS = [
  { installer: "mac", bin: "Contents/Resources/bin", program: "Contents/MacOS/ApplyCalm" },
  { installer: "linux", bin: "resources/bin", program: "applycalm" },
] as const;

void test("the script starts the app beside it with the person's words as they are", () => {
  for (const { installer, bin, program } of SYSTEMS) {
    const home = join(folder, `${installer} with a space`);
    writeCommand(join(home, bin), { installer });
    mkdirSync(dirname(join(home, program)), { recursive: true });
    writeFileSync(join(home, program), `#!/bin/sh\nprintf '%s\\n' "$0" "$@"\nexit 3\n`, {
      mode: 0o755,
    });
    const linked = join(home, "applycalm-cli");
    symlinkSync(join(home, bin, "applycalm-cli"), linked);
    const words = ["send", "1", "two words", "", "$HOME `date` *"];
    const run = () => execFileSync(linked, words, { encoding: "utf8", stdio: "pipe" });
    assert.throws(run, (error) => {
      assert.ok(error instanceof Error && "stdout" in error && "status" in error);
      assert.equal(error.status, 3, "the code of the app is the script's own");
      const started = String(error.stdout).split("\n").slice(0, -1);
      assert.deepEqual(commandIn(started), words);
      return true;
    });
  }
});

void test("the Windows script starts the app beside it and has Windows line ends", () => {
  const home = join(folder, "windows");
  writeCommand(home, { installer: "windows" });
  const script = readFileSync(join(home, "applycalm-cli.cmd"), "utf8");
  assert.equal(script, '@echo off\r\n"%~dp0..\\..\\ApplyCalm.exe" -- command %*\r\n');
});
