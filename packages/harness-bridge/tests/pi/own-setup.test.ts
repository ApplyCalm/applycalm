// How Pi starts with the person's own setup (ARCHITECTURE §3.3, "User override").
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Effect, Result } from "effect";
import { piHarness } from "../../src/pi/harness.ts";
import { piOwnSetup } from "../../src/pi/own-setup.ts";
import { NOTHING_TYPED, type Typed } from "../../src/typed.ts";
import { plantPi } from "./installation.ts";

function folder(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "pi-own-setup-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return cwd;
}
const turnIn = (cwd: string) => ({
  cwd,
  prompt: "Only fill the form.",
  compactPrompt: "Keep the answers.",
  task: "/mcp",
  server: {
    url: "http://127.0.0.1:1/mcp",
    authorization: "Bearer sample-token",
    toolTimeoutSec: 60,
  },
});

/** How Pi starts for a person who typed `typed`, with the run's folder and its one name cut out. */
async function started(t: TestContext, typed: Typed = NOTHING_TYPED, effort?: string) {
  const cwd = folder(t);
  const command = await piOwnSetup({
    setup: {
      program: "pi",
      path: "/bin",
      typed,
      env: { HOME: "/home/sample", PI_CODING_AGENT_DIR: "/home/sample/pi", SECRET_KEY: "no" },
      ownSetup: true,
    },
    turn: turnIn(cwd),
    selected: { provider: "openai", id: "sample" },
    effort,
  });
  const env: Readonly<Record<string, string | undefined>> = command.env;
  const name = env["APPLYCALM_MCP_NAME"] ?? "";
  const cut = (text = "") =>
    text.replaceAll(cwd, "<run>").replaceAll(name.replaceAll("-", "_"), "<ours>");
  return { command, cwd, env, name, cut, args: command.args.map((arg) => cut(arg)) };
}
const typing = (...args: string[]): Typed => ({ args, variables: {} });

const START = ["--mode", "rpc", "--no-session", "--offline"];
const OURS = ["-e", "<run>/pi/applycalm.ts"];
const PICKED = ["--provider", "openai", "--model", "sample"];

void test("Pi starts with the person's folder and settings, and ApplyCalm's extension first", async (t) => {
  const { command, cwd, env, name, cut, args } = await started(t, NOTHING_TYPED, "high");
  assert.deepEqual(args, [...START, ...OURS, ...PICKED, "--thinking", "high"]);
  assert.match(name, /^applycalm-[0-9a-f]{8}$/u);
  assert.match(env["APPLYCALM_ASK_MARK"] ?? "", /^[0-9a-f]{32}$/u);
  const { APPLYCALM_MCP_NAME: _name, APPLYCALM_ASK_MARK: _mark, ...rest } = env;
  const seen = Object.entries(rest).map(([key, value]) => [key, cut(value)]);
  assert.deepEqual(Object.fromEntries(seen), {
    HOME: "/home/sample",
    PI_CODING_AGENT_DIR: "/home/sample/pi",
    PATH: "/bin",
    LANG: "en_US.UTF-8",
    TMPDIR: "<run>/temp",
    TEMP: "<run>/temp",
    TMP: "<run>/temp",
    PI_OFFLINE: "1",
    APPLYCALM_MCP_URL: "http://127.0.0.1:1/mcp",
    APPLYCALM_MCP_AUTH: "Bearer sample-token",
    APPLYCALM_MCP_TIMEOUT: "60",
    APPLYCALM_INSTRUCTIONS: "Only fill the form.",
    APPLYCALM_READY: "<run>/pi/ready",
  });
  assert.equal(command.cwd, join(cwd, "work"));
  assert.ok(existsSync(command.cwd) && existsSync(join(cwd, "temp")));
  const extension = new URL("../../src/pi/own-extension.ts", import.meta.url);
  assert.equal(
    readFileSync(join(cwd, "pi", "applycalm.ts"), "utf8"),
    readFileSync(extension, "utf8"),
  );
});

void test("no two runs share the name of ApplyCalm's server or the mark of its questions", async (t) => {
  const [one, other] = [(await started(t)).env, (await started(t)).env];
  for (const name of ["APPLYCALM_MCP_NAME", "APPLYCALM_ASK_MARK"])
    assert.notEqual(one[name], other[name], name);
});

void test("what is typed for Pi wins, but for how ApplyCalm speaks to it", async (t) => {
  const { args, env } = await started(
    t,
    {
      args: ["--mode", "json", "-p", "--no-mcp", "--model=other", "--thinking", "low", "--offline"],
      variables: { PI_OFFLINE: "0", HOME: "/other", APPLYCALM_MCP_AUTH: "other" },
    },
    "high",
  );
  const typed = ["--model", "other", "--thinking", "low", "--offline"];
  assert.deepEqual(args, [...START.slice(0, 3), ...OURS, ...typed]);
  assert.deepEqual(
    [env["PI_OFFLINE"], env["HOME"], env["APPLYCALM_MCP_AUTH"]],
    ["0", "/other", "Bearer sample-token"],
  );
});

void test("ApplyCalm's tools join a list of tools the person typed", async (t) => {
  const tools = async (...args: string[]) =>
    (await started(t, typing(...args))).args.slice(START.length + OURS.length + PICKED.length);
  const ours = "mcp__<ours>__ac_*";
  assert.deepEqual(await tools("--tools", "read", "--verbose"), [
    "--tools",
    `read,${ours}`,
    "--verbose",
  ]);
  assert.deepEqual(await tools("-t", "read,bash", "--tools=+grep"), [
    "--tools",
    `read,bash,+grep,${ours}`,
  ]);
  // A list that only adds and takes away leaves every other tool.
  assert.deepEqual(await tools("--tools", "+grep, -bash"), ["--tools", "+grep, -bash"]);
});

void test("Pi can be signed in by the person's own setup, with no key for ApplyCalm to give", async (t) => {
  const cwd = folder(t);
  const bin = join(cwd, "bin");
  const setup = { program: plantPi(bin), path: bin, typed: typing("--model", "openai/sample") };
  const end = async (ownSetup: boolean) => {
    const run = piHarness({ ...setup, ownSetup }, {}, "openai/sample").runTurn(turnIn(cwd));
    const signal = AbortSignal.timeout(6000);
    const result = await Effect.runPromise(Effect.result(run), { signal });
    return Result.isSuccess(result) ? result.success : result.failure.step;
  };
  assert.deepEqual([await end(false), await end(true)], ["sign-in", "completed"]);
});
