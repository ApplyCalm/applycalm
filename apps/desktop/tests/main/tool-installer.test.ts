// The program that updates a tool: its lines as it goes, and what is said when it fails.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { linesOf, reasonIn, runInstaller } from "../../src/main/tool-installer.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-tool-installer-"));
after(() => rmSync(root, { recursive: true, force: true }));

function installer(name: string, body: string) {
  const program = join(root, name);
  writeFileSync(program, `#!/bin/sh\n${body}\n`);
  chmodSync(program, 0o755);
  const env = { PATH: "/usr/bin:/bin" };
  return { program, args: ["2.2.0"], env, cwd: root, platform: process.platform };
}

void test("an installer tells its newest line, reads no answer and ends well", async () => {
  const lines: string[] = [];
  const script = installer("good", 'read -r answer; echo "Bringing $1$answer"; sleep 1.5');
  const end = await runInstaller(script, (line) => lines.push(line));
  assert.deepEqual(end, { ok: true, reason: "" });
  assert.deepEqual(lines, ["Bringing 2.2.0"]);
});

void test("one that fails, or can't start, gives its reason", async () => {
  const script = installer(
    "bad",
    'echo "Error: no space on the disk" >&2; echo "See the docs"; exit 3',
  );
  assert.deepEqual(await runInstaller(script, () => {}), {
    ok: false,
    reason: "Error: no space on the disk",
  });
  const gone = { ...script, program: join(root, "gone") };
  assert.deepEqual(await runInstaller(gone, () => {}), { ok: false, reason: "" });
});

void test("the reason is npm's own error, then a line that names one, then the last line", () => {
  const npm = [
    "npm warn old lockfile",
    "npm error code EACCES",
    "npm error syscall rename",
    "npm error path /usr/local/lib/node_modules/@openai/codex",
    "npm error Error: EACCES: permission denied",
    "npm error A complete log of this run can be found in: /x/log",
  ];
  assert.equal(reasonIn(npm), "npm error Error: EACCES: permission denied");
  assert.equal(reasonIn(["Failed to download", "Try claude doctor"]), "Failed to download");
  assert.equal(reasonIn(["Looking", "Stopped"]), "Stopped");
  assert.equal(reasonIn([]), "");
});

void test("a line loses its colours and what a screen can't show, and is cut to fit", () => {
  assert.deepEqual(linesOf("\u001B[32mdone\u001B[0m  now\r\n\n10%\r20%\n"), [
    "done now",
    "10%",
    "20%",
  ]);
  assert.equal(linesOf("a".repeat(500))[0]?.length, 200);
});
