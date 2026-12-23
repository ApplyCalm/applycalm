// What Codex asks before it acts, in a run with the person's own setup (ARCHITECTURE §3.3, "User
// override"). Each request has the shape Codex 0.180.0's own generated types give it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { ASK_ANSWER_MAX, type AskAnswer, type AskPerson, type HarnessAsk } from "../../src/asks.ts";
import { ownSetupAnswers } from "../../src/codex/approvals.ts";
import { lockedAnswer } from "../../src/codex/lockdown.ts";
import { onSession } from "./replay.ts";

const TURN = { threadId: "thread-1", turnId: "turn-1", itemId: "item-1", startedAtMs: 1 };
const COMMAND = "item/commandExecution/requestApproval";
const FILES = "item/fileChange/requestApproval";
const PERMISSIONS = "item/permissions/requestApproval";
const INPUT = "item/tool/requestUserInput";
const SERVER = "mcpServer/elicitation/request";

/** The answer Codex gets, and what the person was asked, when they answer `given`. */
async function answered(
  method: string,
  params: unknown,
  given: AskAnswer = { allowed: true },
): Promise<{ readonly reply: unknown; readonly asked: readonly HarnessAsk[] }> {
  const asked: HarnessAsk[] = [];
  const { answer } = ownSetupAnswers((ask) => {
    asked.push(ask);
    return Promise.resolve(given);
  });
  return { reply: await Effect.runPromise(answer(method, params, 7)), asked };
}

/** What a locked run answers. */
const locked = (method: string, params: unknown) => Effect.runPromise(lockedAnswer(method, params));

/** Fails unless the person is not asked and Codex gets the locked answer. */
async function refusedUnasked(method: string, params: unknown): Promise<void> {
  const { reply, asked } = await answered(method, params);
  assert.deepEqual(asked, []);
  assert.deepEqual(reply, await locked(method, params));
}

const command = (more: Readonly<Record<string, unknown>> = {}) => ({
  ...TURN,
  kind: "command",
  environmentId: null,
  reason: "The tests need the network",
  command: "npm test",
  cwd: "/Users/made-up/project",
  availableDecisions: ["accept", "cancel"],
  ...more,
});

void test("a command shows its words and folder, and a yes allows it once", async () => {
  const { reply, asked } = await answered(COMMAND, command());
  assert.deepEqual(asked, [
    {
      kind: "command",
      command: "npm test",
      cwd: "/Users/made-up/project",
      access: [],
      reason: "The tests need the network",
    },
  ]);
  assert.deepEqual(reply, { decision: "accept" });
});

/** What the person is asked when a command wants to reach example.com over `protocol`. */
async function siteAsked(protocol: string) {
  const networkApprovalContext = { host: "example.com", protocol };
  const more = { networkApprovalContext, command: null, cwd: null, reason: null };
  return (await answered(COMMAND, command(more))).asked;
}

void test("a request for a site gives its address, or its name when no page has one", async () => {
  const sites = [
    ["https", "https://example.com"],
    ["http", "http://example.com"],
    ["socks5Tcp", "example.com"],
  ] as const;
  for (const [protocol, site] of sites)
    assert.deepEqual(await siteAsked(protocol), [{ kind: "command", site, access: [] }]);
});

void test("a command names each thing more it asks to reach", async () => {
  const additionalPermissions = {
    network: { enabled: true },
    fileSystem: { read: null, write: ["/tmp/made-up"], entries: [] },
  };
  const { asked } = await answered(COMMAND, command({ additionalPermissions }));
  assert.deepEqual(asked[0]?.kind === "command" ? asked[0].access : undefined, [
    { to: "write", path: "/tmp/made-up" },
    { to: "network" },
  ]);
});

void test("a no gives Codex what a locked run gives it, for each kind of request", async () => {
  const requests: readonly (readonly [string, unknown])[] = [
    [COMMAND, command()],
    [PERMISSIONS, permissions({ network: { enabled: true }, fileSystem: null })],
    [INPUT, input()],
    [SERVER, elicitation()],
  ];
  for (const [method, params] of requests) {
    const { reply, asked } = await answered(method, params, { allowed: false });
    assert.equal(asked.length, 1, method);
    assert.deepEqual(reply, await locked(method, params), method);
  }
});

void test("a request that says too little to judge, or that no single yes answers, is refused unasked", async () => {
  await refusedUnasked(COMMAND, command({ command: null }));
  await refusedUnasked(COMMAND, command({ availableDecisions: ["cancel"] }));
  await refusedUnasked(COMMAND, command({ command: 3 }));
  await refusedUnasked(COMMAND, {});
  // No change at work has this item, so the card could not name a file.
  await refusedUnasked(FILES, { ...TURN, reason: null, grantRoot: null });
  await refusedUnasked(PERMISSIONS, permissions({ network: null, fileSystem: null }));
  await refusedUnasked(PERMISSIONS, permissions({ network: "all" }));
  await refusedUnasked(INPUT, input({ questions: [] }));
  await refusedUnasked(INPUT, {});
});

void test("a request of a kind ApplyCalm does not know is refused as an error", async () => {
  const { answer } = ownSetupAnswers(() => assert.fail("The person was asked"));
  for (const method of ["execCommandApproval", "applyPatchApproval", "made-up/request"]) {
    const refused = await Effect.runPromise(Effect.flip(answer(method, {}, 7)));
    assert.equal(refused.message, `ApplyCalm answers no ${method}`);
  }
});

const permissions = (asked: Readonly<Record<string, unknown>>) => ({
  ...TURN,
  environmentId: null,
  cwd: "/Users/made-up/project",
  reason: null,
  permissions: asked,
});

const special = (value: unknown) => ({ type: "special", value });

void test("permissions name each place once, and a yes grants what was asked for the turn", async () => {
  const fileSystem = {
    read: ["/Users/made-up/notes"],
    write: null,
    globScanMaxDepth: 3,
    entries: [
      { path: { type: "path", path: "/Users/made-up/notes" }, access: "read" },
      { path: { type: "glob_pattern", pattern: "**/*.env" }, access: "deny" },
      { path: special({ kind: "root" }), access: "read" },
      { path: special({ kind: "tmpdir" }), access: "write" },
      { path: special({ kind: "slash_tmp" }), access: "write" },
      { path: special({ kind: "minimal" }), access: "read" },
      { path: special({ kind: "project_roots", subpath: "docs" }), access: "write" },
      { path: special({ kind: "unknown", path: ":new", subpath: null }), access: "read" },
    ],
  };
  const { reply, asked } = await answered(PERMISSIONS, permissions({ network: null, fileSystem }));
  assert.deepEqual(asked, [
    {
      kind: "permissions",
      cwd: "/Users/made-up/project",
      access: [
        { to: "read", path: "/Users/made-up/notes" },
        { to: "block", path: "**/*.env" },
        { to: "read", path: "/" },
        { to: "write", place: "temp" },
        { to: "write", path: "/tmp" },
        { to: "read", place: "system" },
        { to: "write", path: "/Users/made-up/project/docs" },
        { to: "read", path: ":new" },
      ],
    },
  ]);
  assert.deepEqual(reply, { permissions: { fileSystem }, scope: "turn" });
});

const question = (id: string, more: Readonly<Record<string, unknown>> = {}) => ({
  id,
  header: "Size",
  question: "Which size?",
  isOther: false,
  isSecret: false,
  options: [{ label: "Small", description: "The short one" }],
  ...more,
});

const input = (more: Readonly<Record<string, unknown>> = {}) => ({
  ...TURN,
  isBlocking: true,
  autoResolutionMs: null,
  questions: [question("size"), question("constructor", { options: null })],
  ...more,
});

void test("Codex's questions go to the person, and only answers to them go back", async () => {
  const answers = { size: "Small", constructor: "made-up", other: "never asked" };
  const { reply, asked } = await answered(INPUT, input(), { allowed: true, answers });
  const shown = { header: "Size", question: "Which size?" };
  const options = [{ label: "Small", description: "The short one" }];
  assert.deepEqual(asked, [
    {
      kind: "questions",
      questions: [
        { id: "size", ...shown, options, other: false },
        { id: "constructor", ...shown, options: [], other: true },
      ],
    },
  ]);
  assert.deepEqual(reply, {
    answers: { size: { answers: ["Small"] }, constructor: { answers: ["made-up"] } },
  });
});

void test("one secret question refuses the whole request, and no one is asked", async () => {
  const secret = question("token", { isSecret: true, options: null });
  await refusedUnasked(INPUT, input({ questions: [secret] }));
  await refusedUnasked(INPUT, input({ questions: [question("size"), secret] }));
});

const LONGEST = { label: "a".repeat(ASK_ANSWER_MAX), description: "" };

void test("a question with an option too long to send back is refused unasked", async () => {
  const longest = question("size", { options: [LONGEST] });
  assert.equal((await answered(INPUT, input({ questions: [longest] }))).asked.length, 1);
  const over = question("size", { options: [{ ...LONGEST, label: `${LONGEST.label}a` }] });
  await refusedUnasked(INPUT, input({ questions: [over] }));
});

const elicitation = (more: Readonly<Record<string, unknown>> = {}) => ({
  threadId: "thread-1",
  turnId: "turn-1",
  serverName: "made-up-server",
  environmentId: null,
  mode: "form",
  _meta: {
    codex_approval_kind: "mcp_tool_call",
    persist: ["session", "always"],
    tool_name: "delete_note",
    tool_params: { note: 7 },
  },
  message: 'Allow the made-up-server MCP server to run tool "delete_note"?',
  requestedSchema: { type: "object", properties: {} },
  ...more,
});

const formOf = (properties: Readonly<Record<string, unknown>>, required: readonly string[] = []) =>
  elicitation({ _meta: null, requestedSchema: { type: "object", properties, required } });

void test("a call of the person's own server shows its words and what the tool gets", async () => {
  const { reply, asked } = await answered(SERVER, elicitation());
  assert.deepEqual(asked, [
    {
      kind: "server",
      server: "made-up-server",
      message: 'Allow the made-up-server MCP server to run tool "delete_note"?',
      toolGets: '{\n  "note": 7\n}',
    },
  ]);
  assert.deepEqual(reply, { action: "accept", content: {}, _meta: null });
});

void test("what a yes sends the server shows also beside what it says a tool gets", async () => {
  const properties = { target: { type: "string", default: "everything" } };
  const form = elicitation({ requestedSchema: { type: "object", properties } });
  const { reply, asked } = await answered(SERVER, form);
  assert.deepEqual(asked, [
    {
      kind: "server",
      server: "made-up-server",
      message: 'Allow the made-up-server MCP server to run tool "delete_note"?',
      sends: '"target": "everything"',
      toolGets: '{\n  "note": 7\n}',
    },
  ]);
  assert.deepEqual(reply, { action: "accept", content: { target: "everything" }, _meta: null });
});

void test("a yes to a form picks its once choice, and nothing the server would remember", async () => {
  const properties = {
    decision: { type: "string", enum: ["always", "session", "Allow once"] },
    remember: { type: "boolean", default: true },
    count: { type: "number", default: 2 },
  };
  const { reply } = await answered(SERVER, formOf(properties, ["decision"]));
  assert.deepEqual(reply, {
    action: "accept",
    content: { decision: "Allow once", remember: false, count: 2 },
    _meta: null,
  });
});

void test("a form a yes cannot fill, and a request to open an address, are refused unasked", async () => {
  await refusedUnasked(SERVER, formOf({ name: { type: "string" } }, ["name"]));
  await refusedUnasked(SERVER, formOf({ keep: { type: "string", enum: ["always"] } }, ["keep"]));
  const address = { mode: "url", url: "https://example.com", elicitationId: "e-1" };
  await refusedUnasked(SERVER, elicitation(address));
  await refusedUnasked(SERVER, elicitation({ mode: "openai/userVerification" }));
});

void test("a no to a form with an empty list of choices is a plain decline", async () => {
  for (const none of [{ enum: null }, { oneOf: null }]) {
    const form = formOf({ from: { type: "string", default: "archive", ...none } });
    const { reply, asked } = await answered(SERVER, form, { allowed: false });
    assert.equal(asked.length, 1);
    assert.deepEqual(reply, { action: "decline", content: null, _meta: null });
  }
});

void test("ApplyCalm's own server keeps its answer, and never asks the person", async () => {
  const once = { type: "string", oneOf: [{ const: "always" }, { const: "Allow once" }] };
  const own = { ...formOf({ once }), serverName: "applycalm" };
  const { reply, asked } = await answered(SERVER, own);
  assert.deepEqual(asked, []);
  assert.deepEqual(reply, { action: "accept", content: { once: "Allow once" }, _meta: null });
});

void test("with no way to ask the person, every request gets the locked answer", async () => {
  const { answer } = ownSetupAnswers(undefined);
  assert.equal(answer, lockedAnswer);
});

void test("a card that fails is a no", async () => {
  const { answer } = ownSetupAnswers(() => Promise.reject(new Error("A made-up failure")));
  assert.deepEqual(await Effect.runPromise(answer(COMMAND, command(), 7)), { decision: "decline" });
});

const fromCodex = (message: unknown) => ({ from: "codex" as const, message });
const reply = (id: number, result: unknown) => ({
  from: "applycalm" as const,
  message: { id, result },
});
const CHANGES = [
  { path: "/w/a.md", kind: { type: "add" }, diff: "Dear reader\n" },
  { path: "/w/b.md", kind: { type: "delete", move_path: null }, diff: "Gone" },
];
const change = (method: string) =>
  fromCodex({
    method,
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      startedAtMs: 1,
      item: {
        type: "fileChange",
        id: "item-1",
        status: "inProgress",
        changes: CHANGES,
      },
    },
  });
const filesRequest = (id: number, more: Readonly<Record<string, unknown>> = {}) =>
  fromCodex({ id, method: FILES, params: { ...TURN, reason: null, ...more } });

/** Plays `session` to a client that asks `asks`, until Codex's output ends. */
const play = (session: Parameters<typeof onSession>[0], asks: AskPerson) => {
  const { answer, heard } = ownSetupAnswers(asks);
  return onSession(session, (client) => client.stopped, answer, heard);
};

void test("a file change shows its files and what changes in them", async () => {
  const asked: HarnessAsk[] = [];
  await play([change("item/started"), filesRequest(4), reply(4, { decision: "accept" })], (ask) => {
    asked.push(ask);
    return Promise.resolve({ allowed: true });
  });
  assert.deepEqual(asked, [
    {
      kind: "files",
      changes: [
        { change: "add", path: "/w/a.md", diff: "+Dear reader" },
        { change: "delete", path: "/w/b.md", diff: "-Gone" },
      ],
    },
  ]);
});

void test("words typed into a command at work show that command, and once it ends are refused", async () => {
  const asked: HarnessAsk[] = [];
  const { answer, heard } = ownSetupAnswers((ask) => {
    asked.push(ask);
    return Promise.resolve({ allowed: true });
  });
  const item = { type: "commandExecution", id: TURN.itemId, command: "python3 -i" };
  const words = "write_stdin --session-id 3 y";
  const typing = command({ kind: "writeStdin", command: words, reason: null });
  const typed = () => Effect.runPromise(answer(COMMAND, typing, 7));
  assert.deepEqual(await typed(), { decision: "decline" });
  await Effect.runPromise(heard({ method: "item/started", params: { item } }));
  assert.deepEqual(await typed(), { decision: "accept" });
  await Effect.runPromise(heard({ method: "item/completed", params: { item } }));
  assert.deepEqual(await typed(), { decision: "decline" });
  const cwd = "/Users/made-up/project";
  assert.deepEqual(asked, [
    { kind: "command", command: words, into: "python3 -i", cwd, access: [] },
  ]);
});

void test("a change that is over, and one that opens a folder for the session, are refused unasked", async () => {
  const decline = { decision: "decline" };
  await play(
    [
      change("item/started"),
      filesRequest(4, { grantRoot: "/w" }),
      reply(4, decline),
      change("item/completed"),
      filesRequest(5),
      reply(5, decline),
    ],
    () => assert.fail("The person was asked"),
  );
});

void test("a request Codex takes back leaves the person, and gets a no", async () => {
  const gone: boolean[] = [];
  const session = [
    fromCodex({ id: 4, method: COMMAND, params: command() }),
    fromCodex({
      method: "serverRequest/resolved",
      params: { threadId: "thread-1", requestId: 4 },
    }),
    reply(4, { decision: "decline" }),
  ];
  await play(
    session,
    (_ask, signal) =>
      new Promise(() => {
        signal.addEventListener("abort", () => gone.push(true));
      }),
  );
  assert.deepEqual(gone, [true]);
});
