// A whole turn of a stand-in Codex with launch arguments the person typed in Settings.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect, Schema } from "effect";
import type { HarnessAsk } from "../../src/asks.ts";
import { codexHarness } from "../../src/codex/harness.ts";
import { launchArguments, probeLaunchArguments } from "../../src/codex/lockdown.ts";

const here = dirname(fileURLToPath(import.meta.url));
const runs = join(here, "..", "runs");
const program = join(here, "..", "fixtures", "codex", "mock-server.ts");
const answerOf = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
const spawned = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));

/** Runs a turn in which Codex asks to run a command, and answers what it started and was told. */
async function turnWith(args: readonly string[], model?: string) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "harness-typed-"));
  const answers = join(folder, "answers.jsonl");
  const starts = join(folder, "starts.jsonl");
  const asked: HarnessAsk[] = [];
  try {
    const harness = codexHarness({
      program,
      args,
      ...(model === undefined ? {} : { model }),
      env: {
        PATH: process.env["PATH"] ?? "",
        APPLYCALM_ASK_LOG: answers,
        APPLYCALM_SPAWN_LOG: starts,
      },
    });
    const ended = await Effect.runPromise(
      harness.runTurn({
        cwd: folder,
        prompt: "test",
        compactPrompt: "test",
        task: "say hi",
        server: { url: "http://127.0.0.1:1/mcp", authorization: "made-up", toolTimeoutSec: 5 },
        asks: (ask) => {
          asked.push(ask);
          return Promise.resolve({ allowed: true });
        },
      }),
    );
    const catalog = join(folder, "applycalm-catalog.json");
    return {
      ended,
      asked: asked.map(({ kind }) => kind),
      answer: answerOf(readFileSync(answers, "utf8")),
      servers: readFileSync(starts, "utf8")
        .trim()
        .split("\n")
        .map((line) => spawned(line))
        .filter(([first]) => first === "app-server"),
      catalog: existsSync(catalog) ? catalog : undefined,
    };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const allowed = { id: "ask-1", result: { decision: "accept" } };

void test("what the person typed goes to each Codex of a turn, and a tool it switches on asks them", async () => {
  const args = ["--enable", "shell_tool"];
  const { servers, catalog, ...turn } = await turnWith(args);
  assert.deepEqual(turn, { ended: "completed", asked: ["command"], answer: allowed });
  assert.ok(catalog);
  assert.deepEqual(servers, [probeLaunchArguments(args), launchArguments(catalog, args)]);
});

void test("a model of the person's own provider runs without ApplyCalm's list of models", async () => {
  const args = ["-c", 'model_providers.mine.name="Mine"'];
  const { ended, servers, catalog } = await turnWith(args, "their-own-model");
  assert.equal(ended, "completed");
  assert.equal(catalog, undefined);
  assert.deepEqual(servers, [probeLaunchArguments(args), launchArguments(undefined, args)]);
});
