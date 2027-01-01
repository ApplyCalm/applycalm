// How Pi starts with the person's own setup (ARCHITECTURE §3.3, "User override").
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Effect, Result, Schema } from "effect";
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

const readStart = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);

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
  const start = readStart(readFileSync(join(cwd, "pi", "start.json"), "utf8"));
  const name = start["name"] ?? "";
  const cut = (text = "") =>
    text.replaceAll(cwd, "<run>").replaceAll(name.replaceAll("-", "_"), "<ours>");
  return { command, cwd, env, start, name, cut, args: command.args.map((arg) => cut(arg)) };
}
const typing = (...args: string[]): Typed => ({ args, variables: {} });

const START = ["--mode", "rpc", "--no-session", "--offline"];
const OURS = ["-e", "<run>/pi/applycalm.ts", "-e", "builtin:mcp"];
const PICKED = ["--provider", "openai", "--model", "sample"];

void test("Pi starts with the person's folder and settings, and ApplyCalm's extension first", async (t) => {
  const { command, cwd, env, start, name, cut, args } = await started(t, NOTHING_TYPED, "high");
  assert.deepEqual(args, [...START, ...OURS, ...PICKED, "--thinking", "high"]);
  assert.match(name, /^applycalm-[0-9a-f]{8}$/u);
  assert.match(start["mark"] ?? "", /^[0-9a-f]{32}$/u);
  const { name: _name, mark: _mark, ...rest } = start;
  const seen = (all: object) =>
    Object.fromEntries(Object.entries(all).map(([key, value]) => [key, cut(String(value))]));
  assert.deepEqual(seen(rest), {
    url: "http://127.0.0.1:1/mcp",
    authorization: "Bearer sample-token",
    timeout: "60",
    instructions: "Only fill the form.",
    ready: "<run>/pi/ready",
  });
  // The variables of a program stay readable on Linux, so they only say where that file is.
  assert.deepEqual(seen(env), {
    HOME: "/home/sample",
    PI_CODING_AGENT_DIR: "/home/sample/pi",
    PATH: "/bin",
    LANG: "en_US.UTF-8",
    TMPDIR: "<run>/temp",
    TEMP: "<run>/temp",
    TMP: "<run>/temp",
    PI_OFFLINE: "1",
    APPLYCALM_START: "<run>/pi/start.json",
  });
  if (process.platform !== "win32")
    assert.equal(statSync(join(cwd, "pi", "start.json")).mode & 0o777, 0o600);
  assert.equal(command.cwd, join(cwd, "work"));
  assert.ok(existsSync(command.cwd) && existsSync(join(cwd, "temp")));
  const extension = new URL("../../src/pi/own-extension.ts", import.meta.url);
  assert.equal(
    readFileSync(join(cwd, "pi", "applycalm.ts"), "utf8"),
    readFileSync(extension, "utf8"),
  );
});

void test("no two runs share the name of ApplyCalm's server or the mark of its questions", async (t) => {
  const [one, other] = [(await started(t)).start, (await started(t)).start];
  for (const name of ["name", "mark"]) assert.notEqual(one[name], other[name], name);
});

void test("what is typed for Pi wins, but for how ApplyCalm speaks to it", async (t) => {
  const { args, env, cut } = await started(
    t,
    {
      args: ["--mode", "json", "-p", "--no-mcp", "--model=other", "--thinking", "low", "--offline"],
      variables: { PI_OFFLINE: "0", HOME: "/other", APPLYCALM_START: "other" },
    },
    "high",
  );
  const typed = ["--model", "other", "--thinking", "low", "--offline"];
  assert.deepEqual(args, [...START.slice(0, 3), ...OURS, ...typed]);
  assert.deepEqual(
    [env["PI_OFFLINE"], env["HOME"], cut(env["APPLYCALM_START"])],
    ["0", "/other", "<run>/pi/start.json"],
  );
});

void test("ApplyCalm's tools join a list of tools the person typed", async (t) => {
  const tools = async (...args: string[]) =>
    (await started(t, typing(...args))).args.slice(START.length + OURS.length + PICKED.length);
  const ours = "mcp__<ours>__ac_*";
  // Such a list leaves the tools of every server on, until one in it names a server's.
  assert.deepEqual(await tools("--tools", "read,codemode", "--verbose"), [
    "--tools",
    "read,codemode,mcp__*",
    "--verbose",
  ]);
  assert.deepEqual(await tools("--tools=read, mcp__notes__*"), [
    "--tools",
    `read,mcp__notes__*,${ours}`,
  ]);
  // Pi takes the last list.
  assert.deepEqual(await tools("-t", "read", "--tools", "bash"), ["--tools", "bash,mcp__*"]);
  for (const none of [["--tools", ""], ["--no-tools"], ["-nt"]])
    assert.deepEqual((await tools(...none)).slice(0, 2), ["--tools", ours], none.join(" "));
  // Nothing with a tool added is a list of that tool.
  const added = await tools("--no-tools", "--tools", "+read,-bash");
  assert.deepEqual(added.slice(0, 2), ["--tools", "read,mcp__*"]);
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
