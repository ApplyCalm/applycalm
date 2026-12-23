// Where the Codex of an account sends its runs, asked of a stand-in for Codex in a real process.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexNotFound } from "@applycalm/harness-bridge/codex/probe";
import { codexDestination } from "../../src/main/codex-destination.ts";
import { codexSessions, UnusableHome } from "../../src/main/codex-sessions.ts";

const CODEX = join(import.meta.dirname, "..", "key-codex.ts");

/** The services of an app whose own Codex is the stand-in at `codexPath`, in the folder `home`. */
function servicesIn(root: string, home: string, codexPath: string) {
  return {
    data: root,
    runsDir: join(root, "runs"),
    quitting: new AbortController().signal,
    codexEnv: { PATH: process.env["PATH"] ?? "", CODEX_HOME: home },
    searchRoots: { pathDirs: [], home: root, appDirs: [], platform: process.platform },
    settings: () => ({ language: "en", appearance: "system", codexPath }) as const,
    signIns: { sessions: codexSessions() },
  };
}

void test(
  "the place a Codex sends its runs is read from it each time, and the read leaves no folder",
  { timeout: 20_000 },
  async ({ signal }) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-destination-")));
    const home = join(root, "codex");
    mkdirSync(home);
    try {
      const services = servicesIn(root, home, CODEX);
      const own = await codexDestination(services, null, signal);
      assert.deepEqual([own.name, own.address], [null, null]);
      writeFileSync(join(home, "runs-address"), "https://llm.made-up.example/v1");
      const moved = await codexDestination(services, null, signal);
      assert.equal(moved.address, "https://llm.made-up.example");
      assert.deepEqual(readdirSync(services.runsDir), []);
      await assert.rejects(
        codexDestination(servicesIn(root, home, ""), null, signal),
        CodexNotFound,
      );
      const gone = servicesIn(root, join(root, "gone"), CODEX);
      await assert.rejects(codexDestination(gone, null, signal), UnusableHome);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
