// An update of a provider's tool, with a made-up tool that replaces its own version.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Deferred, Effect, Fiber } from "effect";
import { isBehind } from "../../src/main/tool-source.ts";
import { type PressedTool, toolUpdates } from "../../src/main/tool-update.ts";
import { toolsAtWork } from "../../src/main/tools-at-work.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-tool-update-"));
after(() => rmSync(root, { recursive: true, force: true }));

/** Update on a page that offers 2.2.0. */
const PRESSED = { tool: "claude", version: "2.2.0" };

/** Claude Code 2.1.0, whose `update` runs `script` in a folder with its `version` and `runs`. */
function claude(name: string, script: string) {
  const home = mkdtempSync(join(root, name));
  const program = join(home, "claude");
  writeFileSync(program, `#!/bin/sh\necho ran >> runs\n${script}\n`);
  chmodSync(program, 0o755);
  writeFileSync(join(home, "version"), "2.1.0");
  writeFileSync(join(home, "runs"), "");
  // The program the settings name, which a test can change while an update waits.
  const saved = { program };
  const toolOf = (): PressedTool => {
    const pressed = saved.program;
    return {
      id: "claude",
      path: pressed,
      version: () =>
        Promise.resolve(readFileSync(join(dirname(pressed), "version"), "utf8").trim()),
      newest: (version) =>
        Promise.resolve(
          registry.answers && isBehind(version, "2.2.0")
            ? {
                version: "2.2.0",
                command: "claude update",
                start: { program: pressed, args: ["update"] },
              }
            : null,
        ),
    };
  };
  const registry = { answers: true };
  const atWork = toolsAtWork();
  const services = {
    searchRoots: { pathDirs: [], home, appDirs: [], platform: process.platform },
    installEnv: { PATH: "/usr/bin:/bin", ANTHROPIC_API_KEY: "made-up" },
    toolOf,
    atWork,
  };
  const lines: string[] = [];
  const update = toolUpdates(services, (tool, line) => lines.push(`${tool}: ${line}`));
  const file = (named: string) => join(home, named);
  return {
    update,
    atWork,
    lines,
    saved,
    registry,
    file,
    runs: () => readFileSync(file("runs"), "utf8"),
  };
}

void test("an update brings the new version and tells how far it is, once for two presses", async () => {
  const { update, lines, runs } = claude(
    "good",
    'echo "Fetching 2.2.0"; sleep 2.5; echo 2.2.0 > version',
  );
  const both = await Promise.all([update(PRESSED), update(PRESSED)]);
  assert.deepEqual(both, [
    { kind: "updated", version: "2.2.0" },
    { kind: "updated", version: "2.2.0" },
  ]);
  assert.deepEqual(lines, ["claude: Fetching 2.2.0"]);
  // A setup with the same tool finds it done.
  assert.deepEqual(await update(PRESSED), { kind: "updated", version: "2.2.0" });
  assert.equal(runs(), "ran\n");
});

void test("an update that fails says why, and one that changes nothing says that", async () => {
  const bad = claude("bad", 'echo "Error: the disk is full" >&2; exit 1');
  const failed = { kind: "failed", reason: "Error: the disk is full" };
  assert.deepEqual(await bad.update(PRESSED), failed);
  assert.deepEqual(await claude("same", "exit 0").update(PRESSED), { kind: "unchanged" });
});

void test("no key of the person's reaches the installer", async () => {
  const { update } = claude("keys", 'echo "Failed with key ${ANTHROPIC_API_KEY-none}"; exit 1');
  assert.deepEqual(await update(PRESSED), { kind: "failed", reason: "Failed with key none" });
});

void test("nothing runs while a turn uses the tool", async () => {
  const { update, atWork, runs } = claude("busy", "echo 2.2.0 > version");
  const over = Effect.runSync(Deferred.make<string>());
  const waits = () => Deferred.await(over);
  const harness = atWork.counting(() => ({ runTurn: waits, runSearch: waits }));
  const turn = harness(undefined, false, { cliModel: "claude/sample" }).runTurn({
    cwd: "",
    prompt: "",
    compactPrompt: "",
    task: "",
    server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
  });
  const fiber = Effect.runFork(turn);
  assert.deepEqual(await update(PRESSED), { kind: "busy" });
  assert.equal(runs(), "");
  await Effect.runPromise(Fiber.interrupt(fiber));
  assert.deepEqual(await update(PRESSED), { kind: "updated", version: "2.2.0" });
});

void test("an update that waits brings what the person pressed for, whatever path is saved since", async () => {
  const { update, saved, file } = claude("queued", "sleep 0.2; echo 2.2.0 > version");
  const other = claude("other", "echo 2.2.0 > version");
  const first = update({ tool: "codex", version: "2.2.0" });
  const second = update(PRESSED);
  saved.program = other.file("claude");
  const updated = { kind: "updated", version: "2.2.0" };
  assert.deepEqual(await Promise.all([first, second]), [updated, updated]);
  assert.equal(readFileSync(file("version"), "utf8").trim(), "2.2.0");
  assert.equal(other.runs(), "");
});

void test("a press while another setup's update has the tool away finds it done", async () => {
  const { update, file, runs } = claude(
    "shared",
    "echo > version; sleep 0.5; echo 2.2.0 > version",
  );
  const first = update({ tool: "codex", version: "2.2.0" });
  while (readFileSync(file("version"), "utf8").trim() !== "") await setImmediate();
  const updated = { kind: "updated", version: "2.2.0" };
  assert.deepEqual(await Promise.all([first, update(PRESSED)]), [updated, updated]);
  assert.equal(runs(), "ran\n");
});

void test("trying again never runs the installer of a path saved before", async () => {
  const { update, saved, runs } = claude("left", "echo > version; exit 1");
  assert.deepEqual(await update(PRESSED), { kind: "failed", reason: "" });
  const other = claude("silent", "exit 0");
  writeFileSync(other.file("version"), "");
  saved.program = other.file("claude");
  assert.deepEqual(await update(PRESSED), { kind: "failed", reason: "" });
  assert.equal(runs(), "ran\n");
});

void test("an update that breaks the tool failed, and trying again can mend it", async () => {
  const { update, file } = claude(
    "broken",
    "if [ -e mends ]; then echo 2.2.0 > version; else echo > version; fi",
  );
  assert.deepEqual(await update(PRESSED), { kind: "failed", reason: "" });
  writeFileSync(file("mends"), "");
  assert.deepEqual(await update(PRESSED), { kind: "updated", version: "2.2.0" });
});

void test("an old tool with nothing more to run is not said to be updated", async () => {
  const { update, registry, runs } = claude("gone", "echo 2.2.0 > version");
  registry.answers = false;
  assert.deepEqual(await update(PRESSED), { kind: "failed", reason: "" });
  assert.equal(runs(), "");
});
