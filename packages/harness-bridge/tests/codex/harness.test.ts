import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import type { HarnessAsk } from "../../src/asks.ts";
import { CodexGone } from "../../src/codex/client.ts";
import { codexHarness } from "../../src/codex/harness.ts";
import {
  probeLaunchArguments,
  ProviderNotConfirmed,
  ServerNameTaken,
} from "../../src/codex/lockdown.ts";
import { CodexSignedOut } from "../../src/codex/probe.ts";
import type { ModelUse } from "../../src/token-usage.ts";

const here = dirname(fileURLToPath(import.meta.url));
const runs = join(here, "..", "runs");
const stub = join(here, "..", "fixtures", "codex", "record-args.ts");
const mockServer = join(here, "..", "fixtures", "codex", "mock-server.ts");

function readLines(file: string): string[][] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const parsed: unknown = JSON.parse(line);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string")
        : [];
    });
}

void test("codexHarness launches the probe with plugins, analytics and telemetry off, and a turn whose Codex goes never starts", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "harness-probe-"));
  const capture = join(folder, "probe-args.json");
  let starts = 0;
  try {
    const harness = codexHarness({
      program: stub,
      env: {
        PATH: process.env["PATH"] ?? "",
        APPLYCALM_CAPTURE_ARGS: capture,
        APPLYCALM_FAKE_VERSION: "codex-cli 2.0.0",
      },
    });
    const failure = await Effect.runPromise(
      Effect.flip(
        harness.runTurn({
          cwd: folder,
          prompt: "test",
          compactPrompt: "test",
          task: "test",
          server: {
            url: "http://127.0.0.1:1/mcp",
            authorization: "Bearer test",
            toolTimeoutSec: 5,
          },
          started: () => {
            starts += 1;
          },
        }),
      ),
    );
    assert.ok(failure instanceof CodexGone, String(failure));
    const seen: unknown = JSON.parse(readFileSync(capture, "utf8"));
    assert.deepEqual(seen, probeLaunchArguments());
    assert.equal(starts, 0);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const SERVER = {
  url: "http://127.0.0.1:1/mcp",
  authorization: "Bearer test",
  toolTimeoutSec: 5,
};

for (const ownSetup of [false, true]) {
  void test(`signed-out Codex checks the account before any catalog or plugin launch, own setup ${String(ownSetup)}`, async () => {
    mkdirSync(runs, { recursive: true });
    const folder = mkdtempSync(join(runs, "signed-out-probe-"));
    const log = join(folder, "spawns.jsonl");
    try {
      const harness = codexHarness({
        program: mockServer,
        ownSetup,
        model: "missing-model",
        env: {
          PATH: process.env["PATH"] ?? "",
          APPLYCALM_SIGNED_OUT: "1",
          APPLYCALM_SPAWN_LOG: log,
        },
      });
      const failure = await Effect.runPromise(
        Effect.flip(
          harness.runTurn({
            cwd: folder,
            prompt: "test",
            compactPrompt: "test",
            task: "say hi",
            server: SERVER,
          }),
        ),
      );
      assert.ok(failure instanceof CodexSignedOut, String(failure));
      assert.deepEqual(readLines(log), [["--version"], probeLaunchArguments()]);
      assert.equal(existsSync(join(folder, "applycalm-catalog.json")), false);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
}

void test("codexHarness with an explicit locked model still refuses signed-out accounts before thread/start", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "harness-signed-out-"));
  const methodLog = join(folder, "methods.log");
  try {
    const harness = codexHarness({
      program: mockServer,
      model: "gpt-6.2-sol",
      env: {
        PATH: process.env["PATH"] ?? "",
        APPLYCALM_SIGNED_OUT: "1",
        APPLYCALM_METHOD_LOG: methodLog,
      },
    });
    const failure = await Effect.runPromise(
      Effect.flip(
        harness.runTurn({
          cwd: folder,
          prompt: "test",
          compactPrompt: "test",
          task: "say hi",
          server: SERVER,
        }),
      ),
    );
    assert.ok(failure instanceof CodexSignedOut, String(failure));
    assert.equal(existsSync(methodLog), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("codexHarness in ownSetup mode refuses unconfirmed providers and taken applycalm server names before thread/start", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "harness-own-refuse-"));
  const methodLog = join(folder, "methods.log");
  try {
    const baseTurn = {
      cwd: folder,
      prompt: "test",
      compactPrompt: "test",
      task: "say hi",
      server: SERVER,
    };
    const providerHarness = codexHarness({
      program: mockServer,
      ownSetup: true,
      env: {
        PATH: process.env["PATH"] ?? "",
        APPLYCALM_METHOD_LOG: methodLog,
        APPLYCALM_CONFIG_JSON: JSON.stringify({
          model: "gpt-6.2-sol",
          openai_base_url: "https://proxy.example/v1",
        }),
      },
    });
    const providerErr = await Effect.runPromise(Effect.flip(providerHarness.runTurn(baseTurn)));
    assert.ok(providerErr instanceof ProviderNotConfirmed, String(providerErr));

    const serverHarness = codexHarness({
      program: mockServer,
      ownSetup: true,
      env: {
        PATH: process.env["PATH"] ?? "",
        APPLYCALM_METHOD_LOG: methodLog,
        APPLYCALM_CONFIG_JSON: JSON.stringify({
          model: "gpt-6.2-sol",
          mcp_servers: { applycalm: {} },
        }),
      },
    });
    const serverErr = await Effect.runPromise(Effect.flip(serverHarness.runTurn(baseTurn)));
    assert.ok(serverErr instanceof ServerNameTaken, String(serverErr));
    assert.equal(existsSync(methodLog), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** Runs a turn in which Codex asks to run a command. Answers what the person saw, and Codex got. */
async function askingTurn(ownSetup: boolean) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "harness-asks-"));
  const log = join(folder, "answers.jsonl");
  const asked: HarnessAsk[] = [];
  try {
    const harness = codexHarness({
      program: mockServer,
      ownSetup,
      env: { PATH: process.env["PATH"] ?? "", APPLYCALM_ASK_LOG: log },
    });
    const ended = await Effect.runPromise(
      harness.runTurn({
        cwd: folder,
        prompt: "test",
        compactPrompt: "test",
        task: "say hi",
        server: SERVER,
        asks: (ask) => {
          asked.push(ask);
          return Promise.resolve({ allowed: true });
        },
      }),
    );
    const answer: unknown = JSON.parse(readFileSync(log, "utf8"));
    return { ended, asked, answer };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("a run with the person's own setup asks them before a command, and a yes reaches Codex", async () => {
  assert.deepEqual(await askingTurn(true), {
    ended: "completed",
    asked: [{ kind: "command", command: "npm test", cwd: "/stand-in/project", access: [] }],
    answer: { id: "ask-1", result: { decision: "accept" } },
  });
});

void test("a locked run refuses the same command and never asks, also when it could", async () => {
  assert.deepEqual(await askingTurn(false), {
    ended: "completed",
    asked: [],
    answer: { id: "ask-1", result: { decision: "decline" } },
  });
});

void test("a turn hears the tokens Codex counted, on the model it ran, and whether a key pays", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "harness-usage-"));
  // This Codex tells nothing of a write to its cache, which is not the same as none.
  const tokens = { input: 10, cacheRead: 30, output: 20 };
  const used = async (accountType: string) => {
    const told: (readonly ModelUse[])[] = [];
    const env = {
      PATH: process.env["PATH"] ?? "",
      APPLYCALM_ACCOUNT_TYPE: accountType,
      // Counting asks Codex nothing more than the check before the turn does.
      APPLYCALM_ONE_ACCOUNT_READ: "1",
    };
    const harness = codexHarness({ program: mockServer, ownSetup: true, env });
    const turn = { cwd: folder, prompt: "test", compactPrompt: "test", task: "say hi" };
    const usage = (now: readonly ModelUse[]) => told.push(now);
    const run = harness.runTurn({ ...turn, server: SERVER, usage });
    assert.equal(await Effect.runPromise(run), "completed");
    return told;
  };
  try {
    assert.deepEqual(await used("chatgpt"), [[{ model: "gpt-6.2-sol", tokens }]]);
    assert.deepEqual(await used("apiKey"), [[{ model: "gpt-6.2-sol", ownKey: true, tokens }]]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
