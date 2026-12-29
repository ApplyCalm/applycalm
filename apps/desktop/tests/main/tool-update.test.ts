// An update of a provider's tool, with a made-up tool that replaces its own version.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Deferred, Effect, Fiber } from "effect";
import type { NewestTools } from "../../src/main/newer-tool.ts";
import { isBehind } from "../../src/main/tool-source.ts";
import { toolUpdates } from "../../src/main/tool-update.ts";
import { toolsAtWork } from "../../src/main/tools-at-work.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-tool-update-"));
after(() => rmSync(root, { recursive: true, force: true }));

/** Claude Code 2.1.0, whose `update` runs `script` in a folder with its `version` and `runs`. */
function claude(name: string, script: string) {
  const home = mkdtempSync(join(root, name));
  const program = join(home, "claude");
  writeFileSync(program, `#!/bin/sh\necho ran >> runs\n${script}\n`);
  chmodSync(program, 0o755);
  writeFileSync(join(home, "version"), "2.1.0");
  writeFileSync(join(home, "runs"), "");
  const newest: NewestTools = ({ version }) =>
    Promise.resolve(
      isBehind(version, "2.2.0")
        ? { version: "2.2.0", command: "claude update", start: { program, args: ["update"] } }
        : null,
    );
  const atWork = toolsAtWork();
  const services = {
    searchRoots: { pathDirs: [], home, appDirs: [], platform: process.platform },
    installEnv: { PATH: "/usr/bin:/bin", ANTHROPIC_API_KEY: "made-up" },
    newest,
    versionOf: () => Promise.resolve(readFileSync(join(home, "version"), "utf8").trim()),
    atWork,
  };
  const lines: string[] = [];
  const update = toolUpdates(services, (tool, line) => lines.push(`${tool}: ${line}`));
  return { update, atWork, lines, runs: () => readFileSync(join(home, "runs"), "utf8") };
}

void test("an update brings the new version and tells how far it is, once for two presses", async () => {
  const { update, lines, runs } = claude(
    "good",
    'echo "Fetching 2.2.0"; sleep 2.5; echo 2.2.0 > version',
  );
  const both = await Promise.all([update("claude"), update("claude")]);
  assert.deepEqual(both, [
    { kind: "updated", version: "2.2.0" },
    { kind: "updated", version: "2.2.0" },
  ]);
  assert.deepEqual(lines, ["claude: Fetching 2.2.0"]);
  // A setup with the same tool finds it done.
  assert.deepEqual(await update("claude"), { kind: "updated", version: "2.2.0" });
  assert.equal(runs(), "ran\n");
});

void test("an update that fails says why, and one that changes nothing says that", async () => {
  const bad = claude("bad", 'echo "Error: the disk is full" >&2; exit 1');
  const failed = { kind: "failed", reason: "Error: the disk is full" };
  assert.deepEqual(await bad.update("claude"), failed);
  assert.deepEqual(await claude("same", "exit 0").update("claude"), { kind: "unchanged" });
});

void test("no key of the person's reaches the installer", async () => {
  const { update } = claude("keys", 'echo "Failed with key ${ANTHROPIC_API_KEY-none}"; exit 1');
  assert.deepEqual(await update("claude"), { kind: "failed", reason: "Failed with key none" });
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
  assert.deepEqual(await update("claude"), { kind: "busy" });
  assert.equal(runs(), "");
  await Effect.runPromise(Fiber.interrupt(fiber));
  assert.deepEqual(await update("claude"), { kind: "updated", version: "2.2.0" });
});
