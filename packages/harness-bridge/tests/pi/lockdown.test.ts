// How Pi starts, with nothing typed and with what a person types for it in Settings.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { inspectPi } from "../../src/pi/harness.ts";
import { piCommand } from "../../src/pi/lockdown.ts";
import { NOTHING_TYPED, type Typed } from "../../src/typed.ts";
import { plantPi } from "./installation.ts";

const LOCKED = [
  "--mode",
  "rpc",
  "--no-session",
  "--offline",
  "--no-approve",
  "--no-extensions",
  "--no-skills",
  "--no-prompt-templates",
  "--no-themes",
  "--no-context-files",
];

async function started(typed: Typed, work: "run" | "models" = "run") {
  const cwd = await mkdtemp(join(tmpdir(), "pi-lockdown-"));
  try {
    const turn = {
      cwd,
      prompt: "Only fill the form.",
      compactPrompt: "",
      task: "Fill it",
      server: {
        url: "http://127.0.0.1:1/mcp",
        authorization: "Bearer sample-token",
        toolTimeoutSec: 60,
      },
    };
    const run = { turn, selected: { provider: "openai", id: "sample" } };
    const setup = { program: "pi", path: "/bin", typed };
    const command = await piCommand(setup, cwd, work === "run" ? run : undefined);
    const env: Readonly<Record<string, string | undefined>> = command.env;
    const folder = join(cwd, "home", "agent");
    return { args: command.args.map((arg) => arg.replace(folder, "<agent>")), env, folder };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
const typing = (...args: string[]): Typed => ({ args, variables: {} });

void test("with nothing typed, Pi starts with ApplyCalm's tools alone", async () => {
  const { args, env } = await started(NOTHING_TYPED);
  assert.deepEqual(args, [
    ...LOCKED,
    "-e",
    "builtin:mcp",
    "-e",
    "<agent>/prompt.ts",
    "--tools",
    "mcp__applycalm__ac_*",
    "--provider",
    "openai",
    "--model",
    "sample",
  ]);
  assert.ok(!("APPLYCALM_MORE_TOOLS" in env) && !("APPLYCALM_OWN_PROMPT" in env));
  const listing = await started(NOTHING_TYPED, "models");
  assert.deepEqual(listing.args, [...LOCKED, "--no-tools", "--no-mcp"]);
});

void test("what is typed for Pi wins, and its tools stand beside ApplyCalm's", async () => {
  const { args, env, folder } = await started({
    args: ["--tools=read,bash", "--approve", "--model", "other", "--append-system-prompt=Mine"],
    variables: { PI_OFFLINE: "0", PI_CODING_AGENT_DIR: "/other", APPLYCALM_MCP_AUTH: "other" },
  });
  const given = args.join(" ");
  assert.ok(given.includes("--tools mcp__applycalm__ac_*,read,bash"), given);
  assert.ok(given.endsWith("--approve --model other --append-system-prompt Mine"), given);
  assert.ok(!args.includes("--no-approve") && !args.includes("--provider"));
  assert.equal(env["PI_OFFLINE"], "0");
  assert.deepEqual([env["APPLYCALM_MORE_TOOLS"], env["APPLYCALM_OWN_PROMPT"]], ["1", "1"]);
  // Pi finds ApplyCalm's tool server through these two.
  assert.equal(env["PI_CODING_AGENT_DIR"], folder);
  assert.equal(env["APPLYCALM_MCP_AUTH"], "Bearer sample-token");
});

void test("words typed for Pi after -- name no tool and no model, and stay as typed", async () => {
  const words = ["--", "--tools", "bash", "--model=other"];
  const { args } = await started(typing("--approve", ...words));
  assert.equal(args[args.indexOf("--tools") + 1], "mcp__applycalm__ac_*");
  assert.equal(args[args.indexOf("--model") + 1], "sample");
  assert.deepEqual(args.slice(-words.length), words);
});

void test("the way ApplyCalm speaks to Pi stays when it is typed", async () => {
  const { args } = await started(typing("--mode", "json", "-p", "--session", "one", "--verbose"));
  assert.deepEqual(args.slice(0, 3), ["--mode", "rpc", "--no-session"]);
  assert.equal(args.filter((arg) => arg === "--mode").length, 1);
  assert.deepEqual(args.slice(-1), ["--verbose"]);
  assert.ok(!args.includes("one") && !args.includes("-p"));
});

void test("a key typed in Settings lists its provider's models", async () => {
  const folder = await mkdtemp(join(tmpdir(), "pi-typed-key-"));
  try {
    const program = plantPi(join(folder, "bin"));
    const typed = { args: [], variables: { OPENAI_API_KEY: "offline-catalog" } };
    const setup = { program, path: join(folder, "bin") };
    assert.deepEqual(await Effect.runPromise(inspectPi(setup, {}, folder)), []);
    const models = await Effect.runPromise(inspectPi({ ...setup, typed }, {}, folder));
    assert.deepEqual(
      models.map(({ id }) => id),
      ["openai/sample"],
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
