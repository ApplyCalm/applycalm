// ApplyCalm's own Pi extension, in a process of its own as Pi runs it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const OURS = "mcp__applycalm__ac_ping";

function extension(tools: readonly string[], typed: Readonly<Record<string, string>> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pi-extension-"));
  try {
    const { status, stdout } = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "extension.ts"), ...tools],
      {
        encoding: "utf8",
        timeout: 10_000,
        env: {
          ELECTRON_RUN_AS_NODE: "1",
          PI_CODING_AGENT_DIR: dir,
          APPLYCALM_INSTRUCTIONS: "Only fill the form.",
          ...typed,
        },
      },
    );
    return { status, prompt: stdout };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

void test("a Pi run with a tool beyond ApplyCalm's, or none of them, ends before the task", () => {
  assert.deepEqual(extension([OURS]), { status: 0, prompt: "Only fill the form." });
  assert.equal(extension([OURS, "bash"]).status, 1);
  assert.equal(extension([]).status, 1);
});

void test("typed settings can give Pi more tools and a prompt, beside ApplyCalm's own", () => {
  const more = { APPLYCALM_MORE_TOOLS: "1" };
  assert.equal(extension([OURS, "bash"], more).status, 0);
  assert.equal(extension(["bash"], more).status, 1);
  assert.equal(
    extension([OURS], { ...more, APPLYCALM_OWN_PROMPT: "1" }).prompt,
    "Pi's own\n\nOnly fill the form.",
  );
});
