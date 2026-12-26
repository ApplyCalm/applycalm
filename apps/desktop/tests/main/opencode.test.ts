import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Result } from "effect";
import {
  plantOpenCode,
  waitForCue,
} from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { importHarness } from "../../src/main/import-harness.ts";
import { knownProviders } from "../../src/main/known-providers.ts";
import { openCodeReads } from "../../src/main/opencode.ts";
import { toolsOf } from "./tools-of.ts";
const TURN = {
  cwd: tmpdir(),
  prompt: "",
  compactPrompt: "",
  task: "Read this job.",
  server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
};

void test("missing OpenCode and a saved free choice never reach Codex", async () => {
  const create = importHarness(
    undefined,
    {},
    {
      codex: () => {
        throw new Error("Read Codex preferences");
      },
      openCode: () => undefined,
    },
  );
  const { reasonOf } = await import("../../src/main/cv-import-run.ts");
  for (const source of ["direct", "free"] as const) {
    const openCode = {
      source,
      model: source === "free" ? "opencode/hy4-flash-free" : "openai/sample",
    };
    const harness = create(undefined, true, { openCode });
    const result = await Effect.runPromise(Effect.result(harness.runTurn(TURN)));
    assert.ok(Result.isFailure(result));
    assert.equal(reasonOf(result.failure), "openCodeFailed");
  }
});

void test("machine-wide OpenCode settings outrank the run folder, so discovery stops before launching", async () => {
  const { mkdirSync } = await import("node:fs");
  const { openCodeInstallation } = await import("../../src/main/opencode.ts");
  const home = mkdtempSync(join(tmpdir(), "oc-managed-"));
  try {
    const program = join(home, "opencode");
    const settings = join(home, "system");
    const roots = { home, platform: process.platform, appDirs: [], pathDirs: [home] };
    const place = { searchRoots: roots, tools: toolsOf({}) };
    writeFileSync(program, "", { mode: 0o700 });
    assert.equal(openCodeInstallation(place, [settings])?.program, program);
    mkdirSync(settings);
    assert.equal(openCodeInstallation(place, [settings]), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

function setupChecks() {
  const home = mkdtempSync(join(tmpdir(), "oc-list-"));
  plantOpenCode(home);
  const directModels = new Map<string, ReadonlyMap<string, readonly string[] | undefined>>();
  const stop = new AbortController();
  const known = knownProviders({
    file: join(home, "provider-status.json"),
    stampOf: () => ({ tool: null, changed: 0, size: 0, home }),
    failed: (error) => assert.fail(String(error)),
    quitting: stop.signal,
  });
  const checks = openCodeReads(
    {
      searchRoots: { home, platform: process.platform, appDirs: [], pathDirs: [home] },
      tools: toolsOf({}),
      runsDir: home,
      directModels,
      deletionFailed: () => assert.fail("unexpected session deletion failure"),
      known,
    },
    stop.signal,
  );
  const direct = () => directModels.get("opencode");
  return { home, direct, directModels, checks, stop, known };
}

const discovery = { timeout: 30_000 };

void test(
  "a provider scan retires a completed list even if OpenCode disappeared",
  discovery,
  async () => {
    const { home, direct, checks } = setupChecks();
    try {
      writeFileSync(join(home, "mistral"), "");
      await checks.read("direct");
      assert.ok(direct()?.has("mistral/example"));
      renameSync(join(home, "opencode"), join(home, "removed"));
      checks.invalidate();
      assert.equal(direct()?.size, 0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  },
);

void test(
  "a check left behind by a reload cannot authorize a job selection",
  discovery,
  async () => {
    const { home, direct, checks } = setupChecks();
    try {
      for (const cue of ["hold-auth", "hold-second", "mistral"]) writeFileSync(join(home, cue), "");
      const old = checks.read("direct");
      await waitForCue(home, "snapshot", 15_000);
      checks.invalidate("navigation");
      renameSync(join(home, "hold-auth"), join(home, "released"));
      await waitForCue(home, "second-snapshot", 15_000);
      renameSync(join(home, "mistral"), join(home, "removed"));
      renameSync(join(home, "hold-second"), join(home, "second-released"));
      await old;
      assert.equal(direct()?.size, 0);
      writeFileSync(join(home, "connected"), "");
      await checks.read("refreshDirect");
      assert.deepEqual([...(direct() ?? [])], [["openai/sample", ["low", "high"]]]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  },
);

void test("a model whose levels could not be read counts as unread, and not as one with none", async () => {
  const { home, direct, checks } = setupChecks();
  try {
    for (const cue of ["connected", "levels-fail"]) writeFileSync(join(home, cue), "");
    await checks.read("direct");
    assert.deepEqual([...(direct() ?? [])], [["openai/sample", undefined]]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

void test("a scan during a public list check asks the installation again", discovery, async () => {
  const { home, direct, checks } = setupChecks();
  try {
    const listed = checks.read("free");
    checks.invalidate();
    assert.ok((await listed).length > 0);
    const calls = readFileSync(join(home, "calls"), "utf8");
    assert.equal(calls.match(/session\/delete/g)?.length, 2);
    assert.equal(calls.includes("auth"), false);
    assert.equal(direct(), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

void test("a new window drops an added setup's list that the window before it read", () => {
  const { home, checks, directModels } = setupChecks();
  try {
    const account = "opencode-0d8f2a6e-5b1c-4f7a-9e3d-000000000001";
    directModels.set(account, new Map([["openai/sample", ["low"]]]));
    checks.invalidate("navigation");
    assert.deepEqual([...(directModels.get(account) ?? [])], []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

void test("closing during discovery cannot restore the old list", discovery, async () => {
  const { home, direct, checks, stop } = setupChecks();
  try {
    writeFileSync(join(home, "hold-auth"), "");
    const pending = checks.read("direct");
    await waitForCue(home, "snapshot", 15_000);
    checks.invalidate();
    stop.abort();
    await assert.rejects(pending);
    assert.equal(direct(), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

void test(
  "the last direct list is kept until a check fails, and the free one is not",
  discovery,
  async () => {
    const { home, checks, known } = setupChecks();
    try {
      writeFileSync(join(home, "connected"), "");
      await checks.read("free");
      assert.deepEqual(known.now(), []);
      const models = await checks.read("direct");
      assert.deepEqual(known.now(), [{ kind: "openCode", models }]);
      renameSync(join(home, "opencode"), join(home, "removed"));
      await assert.rejects(checks.read("refreshDirect"));
      assert.deepEqual(known.now(), []);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  },
);
