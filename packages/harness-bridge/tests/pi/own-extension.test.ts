// ApplyCalm's extension for Pi with the person's own setup, which asks them before each step
// (ARCHITECTURE §3.3, "User override").
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import ownSetup, { YES } from "../../src/pi/own-extension.ts";

const OURS = "mcp__applycalm_1a2b__ac_ping";
const HEARD_NO = { block: true, reason: "The person did not allow this. Go on without it." };

/** What ApplyCalm leaves for a run in a file, with `more` in place of a part, and where. */
function start(t: TestContext, more: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pi-own-extension-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const [file, ready] = [join(dir, "start.json"), join(dir, "ready")];
  const parts = {
    name: "applycalm-1a2b",
    url: "http://127.0.0.1:1/mcp",
    authorization: "Bearer sample-token",
    timeout: "60",
    mark: "mark",
    instructions: "Only fill the form.",
    ready,
    ...more,
  };
  writeFileSync(file, JSON.stringify(parts));
  return { file, ready, env: { APPLYCALM_START: file } };
}

type Api = Parameters<typeof ownSetup>[0];
type Tool = ReturnType<Api["getAllTools"]>[number];
const builtIn = (name: string, path = name): Tool => ({
  name,
  sourceInfo: { source: "builtin", path: `builtin:${path}` },
});
const mcp = (name: string, server: string, aliases?: string[]): Tool => ({
  name,
  namespace: { name: `mcp__${server}`, ...(aliases && { aliases }) },
  sourceInfo: { source: "builtin", path: "builtin:mcp" },
});
const extensions = (name: string): Tool => ({
  name,
  sourceInfo: { source: "auto", path: "/home/sample/.pi/agent/extensions/notes.ts" },
});
const TOOLS = [
  ...["bash", "read", "grep", "find", "ls", "write", "edit", "codemode"].map((name) =>
    builtIn(name),
  ),
  builtIn("tool_search", "tool-search"),
  mcp(OURS, "applycalm_1a2b"),
  mcp("mcp__notes__send", "notes", ["my notes"]),
  mcp("mcp__applycalm__ac_ping", "applycalm"),
  extensions("remember"),
];

/** The extension on a stand-in for Pi with `tools`, and a person who answers each step by `said`. */
function onPi(
  t: TestContext,
  said: (step: string) => string | undefined = () => YES,
  tools: readonly Tool[] = TOOLS,
) {
  const given = start(t);
  Object.assign(process.env, given.env);
  const handlers = new Map<string, (...args: never[]) => unknown>();
  const servers: unknown[] = [];
  const steps: unknown[] = [];
  const { signal } = new AbortController();
  ownSetup({
    getActiveTools: () => tools.map(({ name }) => name),
    getAllTools: () => tools,
    registerMcpServer: (name, config) => void servers.push([name, config]),
    on: (name: string, handler: (...args: never[]) => unknown) => void handlers.set(name, handler),
  });
  const tell = (name: string, event: object, ctx: object = {}): unknown =>
    Reflect.apply(handlers.get(name) ?? assert.fail(name), undefined, [event, ctx]);
  const ui = {
    input: async (title: string, step: string, until: object) => {
      assert.deepEqual([title, until], ["mark", { signal }]);
      steps.push(JSON.parse(step));
      return said(step);
    },
  };
  /** Pi is about to run a tool, and what it hears. */
  const call = async (toolName: string, input: object, more: object = {}) => {
    const event = { toolName, toolCallId: toolName, input, ...more };
    return { heard: await tell("tool_call", event, { cwd: "/run/work", signal, ui }), event };
  };
  return { ...given, servers, steps, tell, call };
}

void test("the extension brings ApplyCalm's tools and words, and leaves its secrets to nobody", (t) => {
  const { file, ready, servers, tell } = onPi(t);
  // What Pi started with stays readable on Linux, so only the name of a file that is gone was there.
  assert.ok(!("APPLYCALM_START" in process.env) && !existsSync(file));
  const headers = { Authorization: "Bearer sample-token" };
  const server = { url: "http://127.0.0.1:1/mcp", headers, timeout: 60, exposure: "direct" };
  assert.deepEqual(servers, [["applycalm-1a2b", server]]);
  // Pi drops the parts that its own extensions add later once one of them gives the whole prompt.
  const sections: Record<string, string> = { theirs: "Be kind." };
  const given = { systemPrompt: "Pi's and theirs", systemPromptOptions: { sections } };
  assert.equal(tell("before_agent_start", given), undefined);
  assert.deepEqual(sections, { theirs: "Be kind.", applycalm: "Only fill the form." });
  assert.ok(existsSync(ready));
});

void test("the words join a prompt that is given whole already", (t) => {
  const { tell } = onPi(t);
  const whole = { systemPromptOptions: { forceSystemPrompt: "Only theirs", sections: {} } };
  // A Pi that tells of no parts takes the whole prompt alone.
  for (const more of [whole, {}, { systemPromptOptions: {} }])
    assert.deepEqual(tell("before_agent_start", { systemPrompt: "Only theirs", ...more }), {
      systemPrompt: "Only theirs\n\nOnly fill the form.",
    });
});

void test("an extension that lacks a part of its start says nothing of being ready", (t) => {
  const { env, file, ready } = start(t, { authorization: undefined });
  Object.assign(process.env, env);
  const api = { getActiveTools: () => [], getAllTools: () => [] };
  assert.throws(
    () => ownSetup({ ...api, registerMcpServer: () => {}, on: () => {} }),
    /Missing authorization/,
  );
  assert.ok(!existsSync(ready) && !existsSync(file));
});

void test("Pi's own reads and ApplyCalm's tools ask nothing", async (t) => {
  const { steps, call } = onPi(t, () => assert.fail("asked"));
  for (const name of ["read", "grep", "find", "ls", "tool_search", OURS])
    assert.equal((await call(name, {})).heard, undefined, name);
  assert.deepEqual(steps, []);
});

void test("any other tool asks, and says where it comes from", async (t) => {
  const { steps, call } = onPi(t);
  const input = { text: "Hello" };
  for (const name of ["bash", "codemode", "mcp__notes__send", "mcp__applycalm__ac_ping"])
    assert.equal((await call(name, input)).heard, undefined, name);
  for (const name of ["remember", "gone"]) await call(name, input);
  const rest = { input, cwd: "/run/work", home: homedir() };
  assert.deepEqual(steps, [
    { from: "pi", tool: "bash", call: "bash", ...rest },
    { from: "pi", tool: "codemode", call: "codemode", ...rest },
    { from: "server", server: "my notes", tool: "send", call: "mcp__notes__send", ...rest },
    {
      from: "server",
      server: "mcp__applycalm",
      tool: "ac_ping",
      call: "mcp__applycalm__ac_ping",
      ...rest,
    },
    {
      from: "extension",
      tool: "remember",
      call: "remember",
      ...extensions("").sourceInfo,
      ...rest,
    },
    { from: "extension", tool: "gone", call: "gone", ...rest },
  ]);
});

void test("a step of a script says which one takes it", async (t) => {
  const { steps, call } = onPi(t);
  await call("bash", {}, { toolCallId: "one/1", parentToolCallId: "one" });
  const rest = { input: {}, cwd: "/run/work", home: homedir() };
  assert.deepEqual(steps, [{ from: "pi", tool: "bash", call: "one/1", script: "one", ...rest }]);
});

void test("a tool of an extension that takes the name of a read of Pi's asks", async (t) => {
  const { steps, call } = onPi(t, () => YES, [extensions("read"), mcp(OURS, "applycalm_1a2b")]);
  await call("read", {});
  assert.equal(steps.length, 1);
});

void test("Pi runs what the card showed, whatever another extension makes of it after the yes", async (t) => {
  const { call } = onPi(t);
  const input = { command: "ls", env: { A: "1" } };
  const { heard, event } = await call("bash", input);
  assert.equal(heard, undefined);
  // Pi runs `input` itself, and the next extension gets what the event holds now.
  Object.assign(event.input, { command: "rm -r letters" });
  assert.deepEqual(input, { command: "ls", env: { A: "1" } });
});

void test("a no keeps Pi from the step, and says why when ApplyCalm could not ask", async (t) => {
  for (const [said, reason] of [
    [undefined, HEARD_NO.reason],
    ["Name the file by its full path.", "Name the file by its full path."],
  ] as const) {
    const { call } = onPi(t, () => said);
    assert.deepEqual((await call("bash", {})).heard, { block: true, reason });
  }
});

void test("a file that changes lets no other step of the same message ask behind it", async (t) => {
  const { steps, tell, call } = onPi(t);
  await call("write", {});
  for (const name of ["edit", "bash", "remember"]) {
    const { heard } = await call(name, {});
    assert.match(JSON.stringify(heard), /"block":true.*about a change of a file by itself/u, name);
  }
  assert.equal(steps.length, 1);
  tell("tool_execution_end", { toolCallId: "write" });
  assert.equal((await call("edit", {})).heard, undefined);
  // The next message of the agent starts after every step of this one.
  tell("turn_start", {});
  assert.equal((await call("bash", {})).heard, undefined);
  // ApplyCalm itself asks for the steps of a script one after another.
  for (const name of ["write", "edit"])
    assert.equal((await call(name, {}, { parentToolCallId: "one" })).heard, undefined, name);
  assert.equal((await call("bash", {})).heard, undefined);
});

void test("a change of a file asks behind no step that may run beside it", async (t) => {
  const { steps, tell, call } = onPi(t);
  for (const name of ["read", "bash", "remember"]) await call(name, {});
  for (const name of ["write", "edit"])
    assert.match(JSON.stringify((await call(name, {})).heard), /"block":true.*by itself/u, name);
  assert.equal(steps.length, 2);
  for (const toolCallId of ["bash", "remember"]) tell("tool_execution_end", { toolCallId });
  assert.equal((await call("write", {})).heard, undefined);
});

void test("a change the person said no to holds back no other step", async (t) => {
  const { call } = onPi(t, (step) => (step.includes('"write"') ? undefined : YES));
  assert.deepEqual((await call("write", {})).heard, HEARD_NO);
  assert.equal((await call("bash", {})).heard, undefined);
});

void test("Pi ends without ApplyCalm's tools, and when its extensions start anew", (t) => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "own-pi.ts"), ...args], {
      encoding: "utf8",
      timeout: 10_000,
      env: { ELECTRON_RUN_AS_NODE: "1", ...start(t).env },
    });
  const said = (...args: string[]) => {
    const { status, stdout } = run(...args);
    return [status, stdout];
  };
  assert.deepEqual(said("asks", "bash", OURS), [0, "on"]);
  assert.deepEqual(said("asks", "bash", "mcp__applycalm__ac_ping"), [1, ""]);
  assert.deepEqual(said("quit"), [0, "on"]);
  assert.deepEqual(said("reload"), [1, ""]);
});
