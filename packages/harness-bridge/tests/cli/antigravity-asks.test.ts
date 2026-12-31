// What the person is asked before Antigravity acts with their own setup (ARCHITECTURE §3.3, "User
// override"). The requests have the shapes of T3 Code's tests and of the tools of 1.6.7.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RequestPermissionRequest, ToolKind } from "@agentclientprotocol/sdk";
import type { AskAnswer, AskPerson, HarnessAsk } from "../../src/asks.ts";
import { antigravityAsks } from "../../src/cli/antigravity-asks.ts";

const YES: AskAnswer = { allowed: true };
const NO: AskAnswer = { allowed: false };
const picked = (optionId: string) => ({ outcome: { outcome: "selected", optionId } });
const OPTIONS: RequestPermissionRequest["options"] = [
  { optionId: "always", name: "Allow always", kind: "allow_always" },
  { optionId: "allow", name: "Allow", kind: "allow_once" },
  { optionId: "deny", name: "Deny", kind: "reject_once" },
];

/** A folder with made-up files, and what the person sees and Antigravity hears. */
function asking(t: TestContext, person: AskPerson = () => Promise.resolve(YES)) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-agy-asks-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cards: HarnessAsk[] = [];
  const asks = antigravityAsks((ask, gone, stands) => {
    cards.push(ask);
    return person(ask, gone, stands);
  });
  let calls = 0;
  const answer = (title: string, rawInput: unknown, kind?: ToolKind) => {
    calls += 1;
    const toolCall = { toolCallId: `call_${calls}`, title, rawInput, ...(kind && { kind }) };
    const request = { sessionId: "s", toolCall, options: OPTIONS };
    return asks.answer(request, new AbortController().signal);
  };
  return { cards, answer, asks, at: (name: string) => join(cwd, name) };
}

/** The card of a call that shows all it gets, under Antigravity's own title for it. */
const whole = (tool: string, input: unknown) => ({
  kind: "server",
  server: "Antigravity",
  builtIn: true,
  tool,
  message: "",
  toolGets: JSON.stringify(input, null, 2),
});

void test("a command shows its words, its folder and why", async (t) => {
  const { cards, answer } = asking(t);
  const input = { CommandLine: "ls letters", Cwd: "/made-up/notes", WaitMsBeforeAsync: 500 };
  assert.deepEqual(
    await answer(
      "ls letters",
      { ...input, toolSummary: "List the letters", toolAction: "Listing" },
      "execute",
    ),
    picked("allow"),
  );
  await answer("ls letters", { ...input, IsDaemon: false }, "execute");
  // Antigravity recommends the first of these for most commands.
  const more = { NotificationTimeoutSeconds: 60, waitForPreviousTools: true };
  await answer("ls letters", { ...input, ...more, explanation: "See them all" }, "execute");
  const card = { kind: "command", command: "ls letters", cwd: "/made-up/notes", access: [] };
  assert.deepEqual(cards, [
    { ...card, reason: "List the letters" },
    card,
    { ...card, reason: "See them all" },
  ]);
});

void test("a command with a part no card has a place for shows all that it gets", async (t) => {
  const { cards, answer } = asking(t);
  const inputs = [
    { CommandLine: "serve", Cwd: "/made-up", IsDaemon: true },
    { CommandLine: "ls", Cwd: "notes" },
    { CommandLine: "ls" },
    { CommandLine: "ls", Cwd: "/made-up", RunPersistent: true },
  ];
  for (const input of inputs) await answer("ls", input, "execute");
  assert.deepEqual(
    cards,
    inputs.map((input) => whole("ls", input)),
  );
});

void test("a server's tool cannot look like another call by what it gets", async (t) => {
  const { cards, answer, at } = asking(t);
  writeFileSync(at("letter.txt"), "Dear all\n");
  const named = { ServerName: "notes", ToolName: "list", Arguments: {} };
  const calls = [
    ["Run mcp_github_delete_repo?", { repo: "letters", ...named }],
    ["Run mcp_github_delete_repo?", named],
    ["Run mcp_github_delete_repo", { CommandLine: "ls", Cwd: "/made-up" }],
    ["Run mcp_github_delete_repo?", { TargetFile: at("letter.txt"), CodeContent: "Hello\n" }],
    // Its title names the tool that runs, and a part nobody knows could name another.
    ["MCP Tool delete_repo", named],
    ["MCP Tool list?", { ...named, repo: "letters" }],
    // Antigravity named no server here before 1.5.8.
    ["Running delete_repo", named],
    ["Running write_file", { TargetFile: at("letter.txt"), CodeContent: "Hello\n" }],
    // A command has its own words as a title, which can be those of a tool.
    ["Run mcp_applycalm-1a2b_ac_ping", { CommandLine: "Run mcp_applycalm-1a2b_ac_ping", Cwd: "/" }],
  ] as const;
  for (const [title, input] of calls)
    for (const kind of ["execute", "edit", "other"] as const) await answer(title, input, kind);
  assert.deepEqual(
    cards,
    calls.flatMap(([title, input]) => [1, 2, 3].map(() => whole(title, input))),
  );
});

void test("a call Antigravity asks for by its id shows what it said of it before", async (t) => {
  const { cards, asks, at } = asking(t);
  const said = [
    ["execute", "ls letters", { CommandLine: "ls letters", Cwd: "/made-up" }],
    ["edit", "Run write_to_file?", { TargetFile: at("new.txt"), CodeContent: "Hello\n" }],
  ] as const;
  const gone = new AbortController().signal;
  for (const [kind, title, rawInput] of said) {
    asks.heard({ sessionUpdate: "tool_call", toolCallId: kind, title, kind, rawInput });
    asks.heard({ sessionUpdate: "tool_call_update", toolCallId: kind, status: "in_progress" });
    const request = { sessionId: "s", toolCall: { toolCallId: kind }, options: OPTIONS };
    assert.deepEqual(await asks.answer(request, gone), picked("allow"));
  }
  assert.deepEqual(cards, [
    { kind: "command", command: "ls letters", cwd: "/made-up", access: [] },
    { kind: "files", changes: [{ change: "add", path: at("new.txt"), diff: "+Hello" }] },
  ]);
});

void test("a server's tool stays one when the request for it has another title", async (t) => {
  const { cards, asks } = asking(t);
  const title = "Run mcp_notes_send?";
  const rawInput = { CommandLine: "ls", Cwd: "/made-up" };
  const call = { toolCallId: "call", title, kind: "execute", rawInput } as const;
  asks.heard({ sessionUpdate: "tool_call", ...call });
  // Nothing said of the input later does not take back what was said of it.
  asks.heard({ sessionUpdate: "tool_call_update", toolCallId: "call", rawInput: {} });
  const toolCall = { toolCallId: "call", title: "Approve operation" };
  const request = { sessionId: "s", toolCall, options: OPTIONS };
  await asks.answer(request, new AbortController().signal);
  assert.deepEqual(cards, [whole(title, rawInput)]);
});

void test("a command or a change that comes without its input is a no without a card", async (t) => {
  const { cards, answer, asks } = asking(t);
  const calls = [
    ["node analyze.mjs", undefined, "execute"],
    ["node analyze.mjs", {}, "execute"],
    ["Run write_to_file?", undefined, "edit"],
    ["Delete letter.txt", null, "delete"],
    ["", undefined, "read"],
  ] as const;
  for (const [title, input, kind] of calls)
    assert.deepEqual(await answer(title, input, kind), picked("deny"));
  assert.deepEqual(cards, []);
  assert.match(asks.refused() ?? "", /does not say what it does/u);
});

void test("a file Antigravity writes or changes shows the lines", async (t) => {
  const { cards, answer, at } = asking(t);
  const TargetFile = at("letter.txt");
  writeFileSync(TargetFile, "Dear all,\nold words\nBye\n");
  const Description = "Say it better";
  const older = [
    { TargetFile: at("new.txt"), CodeContent: "Hello\n", Overwrite: false, Description },
    { TargetFile, CodeContent: "Dear all,\nnew words\nBye\n", Overwrite: true },
    {
      TargetFile,
      TargetContent: "old words",
      ReplacementContent: "few words",
      StartLine: 2,
      EndLine: 2,
    },
    { TargetFile, TargetContent: "old words", ReplacementContent: "", AllowMultiple: false },
    {
      TargetFile,
      ReplacementChunks: [
        { TargetContent: "all", ReplacementContent: "Ada", AllowMultiple: false },
        { TargetContent: "Bye", ReplacementContent: "Best" },
      ],
    },
  ];
  const Path = TargetFile;
  const newer = [
    { Path: at("new.txt"), Content: "Hello\n", Overwrite: false, toolSummary: Description },
    { Path, Content: "Dear all,\nnew words\nBye\n", Overwrite: true, Append: false },
    { Path, Target: "old words", Replacement: "few words" },
    { Path, Target: "old words", Replacement: "", AllowMultiple: false },
    {
      Path,
      Edits: [
        { Target: "all", Replacement: "Ada" },
        { Target: "Bye", Replacement: "Best" },
      ],
    },
  ];
  for (const input of [...older, ...newer])
    assert.deepEqual(await answer("Run edit_file?", input, "edit"), picked("allow"));
  const card = (change: "add" | "update", diff: string, path = TargetFile) => ({
    kind: "files",
    changes: [{ change, path, diff }],
  });
  const shown = [
    card("add", "+Hello", at("new.txt")),
    card("update", "-old words\n+new words"),
    card("update", "-old words\n+few words"),
    card("update", "-old words\n+"),
    card("update", "-Dear all,\n-old words\n-Bye\n+Dear Ada,\n+old words\n+Best"),
  ];
  assert.deepEqual(cards, [...shown, ...shown]);
});

void test("text Antigravity adds to a file shows its lines, where it is clear how they join", async (t) => {
  const { cards, answer, at } = asking(t);
  writeFileSync(at("letter.txt"), "Dear all,\n");
  writeFileSync(at("open.txt"), "no end of line");
  const adds = (name: string) => ({ Path: at(name), Content: "Bye\n", Append: true });
  const names = ["letter.txt", "new.txt", "open.txt"];
  for (const name of names)
    assert.deepEqual(await answer("Run write_file?", adds(name), "edit"), picked("allow"));
  // It says two things at once.
  const both = { ...adds("letter.txt"), Overwrite: true };
  await answer("Run write_file?", both, "edit");
  const file = (change: "add" | "update", name: string) => ({
    kind: "files",
    changes: [{ change, path: at(name), diff: "+Bye" }],
  });
  assert.deepEqual(cards, [
    file("update", "letter.txt"),
    file("add", "new.txt"),
    whole("Run write_file?", adds("open.txt")),
    whole("Run write_file?", both),
  ]);
});

void test("a change nobody could judge is a no without a card", async (t) => {
  const { cards, answer, asks, at } = asking(t);
  const TargetFile = at("letter.txt");
  writeFileSync(TargetFile, "same\nsame\n");
  writeFileSync(at("two.txt"), "one\ntwo\n");
  const inputs = [
    { TargetFile, TargetContent: "same", ReplacementContent: "other" },
    { TargetFile, TargetContent: "none", ReplacementContent: "other" },
    { TargetFile: "letter.txt", CodeContent: "Hello" },
    { TargetFile: "~/letter.txt", CodeContent: "Hello" },
    // A part it does not know leaves the place still to be judged.
    { TargetFile: "letter.txt", CodeContent: "Hello", Append: true },
    { Path: "letter.txt", Edits: [] },
    // Nobody could tell which file it changes, or in how many places.
    { TargetFile, Path: at("other.txt"), CodeContent: "Hello" },
    { Path: TargetFile, Target: "same", Replacement: "other", AllowMultiple: true },
    { Path: TargetFile, Edits: [{ Target: "same", Replacement: "a", AllowMultiple: true }] },
    { TargetFile, ReplacementChunks: [{ TargetContent: "same", AllowMultiple: true }] },
    { Path: TargetFile, Edits: '[{"Target":"same","AllowMultiple":true}]' },
    // Antigravity 1.6.7 changes every place that has the words, and nothing in these says so.
    { Path: TargetFile, Edits: [{ Target: "same", Replacement: "other" }] },
    { Path: TargetFile, Edits: [{ Target: "same", Replacement: "other", Line: 1 }] },
    { Path: TargetFile, Target: "same", Replacement: "other", Line: 1 },
    { Path: TargetFile, target: "same", Replacement: "other" },
    { file_path: TargetFile, old_str: "same", new_str: "other" },
    // The first of these makes a second place for the next one.
    {
      Path: at("two.txt"),
      Edits: [
        { Target: "one", Replacement: "two" },
        { Target: "two", Replacement: "2" },
      ],
    },
  ];
  for (const input of inputs)
    assert.deepEqual(await answer("Run edit_file?", input, "edit"), picked("deny"));
  assert.deepEqual(cards, []);
  assert.match(asks.refused() ?? "", /can't show the person/u);
});

void test("a change with parts it does not know shows all of them, while the file stands", async (t) => {
  let change: (() => void) | undefined;
  const { cards, answer, at } = asking(t, () => {
    change?.();
    return Promise.resolve(YES);
  });
  const TargetFile = at("letter.txt");
  writeFileSync(TargetFile, "one\ntwo\n");
  const ArtifactMetadata = { Summary: "A list" };
  const inputs = [
    { TargetFile, ReplacementChunks: [{ TargetContent: "one", Line: 1 }] },
    { Path: TargetFile, Target: "one", Replacement: "1", ArtifactMetadata },
    { Path: TargetFile, Content: "three\n", ArtifactMetadata },
  ];
  for (const input of inputs)
    assert.deepEqual(await answer("Run edit_file?", input, "edit"), picked("allow"));
  assert.deepEqual(
    cards,
    inputs.map((input) => whole("Run edit_file?", input)),
  );
  change = () => writeFileSync(TargetFile, "the person's own words\n");
  assert.deepEqual(await answer("Run edit_file?", inputs[0], "edit"), picked("deny"));
});

void test("a change with parts it does not know names its file by where it is", async (t) => {
  const { cards, answer, at } = asking(t);
  mkdirSync(at("letters"));
  writeFileSync(at("letters/letter.txt"), "one\n");
  // The one kind of link that Windows lets anybody make.
  symlinkSync(at("letters"), at("link"), "junction");
  const input = { Path: at(join("link", "letter.txt")), Edits: [{ Target: "one" }] };
  await answer("Run edit_file?", input, "edit");
  const there = { ...input, Path: at(join("letters", "letter.txt")) };
  assert.deepEqual(cards, [whole("Run edit_file?", there)]);
});

void test("a server's tool names the server, and any other tool all that it gets", async (t) => {
  const { cards, answer } = asking(t);
  const Arguments = { text: "Hello" };
  const toolSummary = "Send it";
  await answer("MCP Tool send?", { ServerName: "notes", ToolName: "send", Arguments, toolSummary });
  await answer("MCP Tool list", { ServerName: "notes", ToolName: "list" });
  await answer("Run view_file?", { AbsolutePath: "/made-up/a.txt" }, "read");
  // With nothing said of what a tool gets, the card says so.
  await answer("Read config.yaml", undefined, "read");
  await answer("Run mcp_notes_list?", undefined, "execute");
  const tool = { kind: "server", server: "Antigravity", builtIn: true, message: "" };
  const notes = { kind: "server", server: "notes", message: "" };
  assert.deepEqual(cards, [
    { ...notes, tool: "send", toolGets: JSON.stringify(Arguments, null, 2) },
    { ...notes, tool: "list", toolGets: "{}" },
    whole("Run view_file?", { AbsolutePath: "/made-up/a.txt" }),
    { ...tool, tool: "Read config.yaml", note: "inputUnsaid" },
    { ...tool, tool: "Run mcp_notes_list?", note: "inputUnsaid" },
  ]);
});

void test("a question waits for the person's own choice", async (t) => {
  const given = [{ allowed: true, answers: { interaction_1: "The short one" } }, NO];
  const { cards, asks } = asking(t, () => Promise.resolve(given.shift() ?? NO));
  const request = {
    sessionId: "s",
    toolCall: { toolCallId: "interaction_1", title: "Which letter?" },
    options: [
      { optionId: "0", name: "The long one", kind: "allow_once" as const },
      { optionId: "1", name: "The short one", kind: "allow_once" as const },
    ],
  };
  const gone = new AbortController().signal;
  assert.deepEqual(await asks.answer(request, gone), picked("1"));
  assert.deepEqual(cards, [
    {
      kind: "questions",
      questions: [
        {
          id: "interaction_1",
          header: "",
          question: "Which letter?",
          options: ["The long one", "The short one"].map((label) => ({ label, description: "" })),
          other: false,
        },
      ],
    },
  ]);
  // It has no choice for a no.
  assert.deepEqual(await asks.answer(request, gone), { outcome: { outcome: "cancelled" } });
  // Two choices with one name leave nobody to tell which was meant.
  const same = request.options.map((option) => ({ ...option, name: "Yes" }));
  const unclear = await asks.answer({ ...request, options: same }, gone);
  assert.deepEqual(unclear, { outcome: { outcome: "cancelled" } });
  // And one with no name at all would be what an answer that is missing picks.
  const blank = { optionId: "", name: " ", kind: "allow_once" as const };
  const unnamed = await asks.answer({ ...request, options: [blank] }, gone);
  assert.deepEqual(unnamed, { outcome: { outcome: "cancelled" } });
  assert.equal(cards.length, 2);
});
