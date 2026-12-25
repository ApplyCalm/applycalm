// What Settings shows of a Codex that can't be asked, without starting one.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { overviewOf } from "../../src/main/codex-overview.ts";
import { codexSessions } from "../../src/main/codex-sessions.ts";
import { toolsOf } from "./tools-of.ts";

const settings = () =>
  ({
    language: "en",
    appearance: "system",
    codexPath: process.execPath,
    tools: { codex: { variables: [{ name: "OPENAI_API_KEY", sensitive: true }] } },
  }) as const;

void test("a Codex whose saved value can't be read shows an error in place of its last models", async () => {
  const root = mkdtempSync(join(tmpdir(), "codex-locked-"));
  try {
    const services = {
      data: root,
      runsDir: join(root, "runs"),
      quitting: new AbortController().signal,
      tools: toolsOf({ PATH: "" }, settings),
      searchRoots: { pathDirs: [], home: root, appDirs: [], platform: process.platform },
      settings,
      signIns: { sessions: codexSessions() },
    };
    const found = await overviewOf(services, null);
    assert.equal(found.state, "error");
    assert.deepEqual(found.models, []);
    assert.equal(found.signedIn, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
