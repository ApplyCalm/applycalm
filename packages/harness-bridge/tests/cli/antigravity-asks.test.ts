// What the person is asked before Antigravity acts with their own setup (ARCHITECTURE §3.3, "User
// override"). The requests have the shapes of T3 Code's tests and of the tools of 1.6.7.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk";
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
  const answer = (title: string, rawInput?: unknown) => {
    calls += 1;
    const toolCall = { toolCallId: `call_${calls}`, title, rawInput };
    const request = { sessionId: "s", toolCall, options: OPTIONS };
    return asks.answer(request, new AbortController().signal);
  };
  return { cards, answer, asks, at: (name: string) => join(cwd, name) };
}

void test("a command shows its words, its folder and why", async (t) => {
  const { cards, answer } = asking(t);
  const input = { CommandLine: "ls letters", Cwd: "/made-up/notes", WaitMsBeforeAsync: 500 };
  assert.deepEqual(
    await answer("ls letters", {
      ...input,
      toolSummary: "List the letters",
      toolAction: "Listing",
    }),
    picked("allow"),
  );
  await answer("ls letters", { ...input, IsDaemon: false });
  const card = { kind: "command", command: "ls letters", cwd: "/made-up/notes", access: [] };
  assert.deepEqual(cards, [{ ...card, reason: "List the letters" }, card]);
});

void test("a command with a part no card has a place for shows all that it gets", async (t) => {
  const { cards, answer } = asking(t);
  const inputs = [
    { CommandLine: "serve", Cwd: "/made-up", IsDaemon: true },
    { CommandLine: "ls", Cwd: "notes" },
    { CommandLine: "ls" },
    { CommandLine: "ls", Cwd: "/made-up", RunPersistent: true },
  ];
  // The title is the agent's own word for the call, so a command can name itself anything.
  for (const input of inputs) await answer("Run mcp_applycalm-1a2b_ac_ping?", input);
  assert.deepEqual(
    cards,
    inputs.map((input) => ({
      kind: "server",
      server: "Antigravity",
      builtIn: true,
      tool: "Run mcp_applycalm-1a2b_ac_ping?",
      message: "",
      toolGets: JSON.stringify(input, null, 2),
    })),
  );
});

void test("a file Antigravity writes or changes shows the lines", async (t) => {
  const { cards, answer, at } = asking(t);
  const TargetFile = at("letter.txt");
  writeFileSync(TargetFile, "Dear all,\nold words\nBye\n");
  const Description = "Say it better";
  const inputs = [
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
  ];
  for (const input of inputs)
    assert.deepEqual(await answer("Run edit_file?", input), picked("allow"));
  const card = (change: "add" | "update", diff: string, path = TargetFile) => ({
    kind: "files",
    changes: [{ change, path, diff }],
  });
  assert.deepEqual(cards, [
    card("add", "+Hello", at("new.txt")),
    card("update", "-old words\n+new words"),
    card("update", "-old words\n+few words"),
    card("update", "-old words\n+"),
  ]);
});

void test("a change nobody could judge is a no without a card", async (t) => {
  const { cards, answer, asks, at } = asking(t);
  const TargetFile = at("letter.txt");
  writeFileSync(TargetFile, "same\nsame\n");
  const inputs = [
    { TargetFile, TargetContent: "same", ReplacementContent: "other" },
    { TargetFile, TargetContent: "none", ReplacementContent: "other" },
    { TargetFile: "letter.txt", CodeContent: "Hello" },
    { TargetFile: "~/letter.txt", CodeContent: "Hello" },
    // A part it does not know leaves the place still to be judged.
    { TargetFile: "letter.txt", CodeContent: "Hello", Append: true },
  ];
  for (const input of inputs)
    assert.deepEqual(await answer("Run edit_file?", input), picked("deny"));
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
  const ReplacementChunks = [
    { TargetContent: "one", ReplacementContent: "1" },
    { TargetContent: "two", ReplacementContent: "2" },
  ];
  const input = { TargetFile, ReplacementChunks };
  assert.deepEqual(await answer("Run edit_file?", input), picked("allow"));
  assert.deepEqual(cards, [
    {
      kind: "server",
      server: "Antigravity",
      builtIn: true,
      tool: "Run edit_file?",
      message: "",
      toolGets: JSON.stringify(input, null, 2),
    },
  ]);
  change = () => writeFileSync(TargetFile, "the person's own words\n");
  assert.deepEqual(await answer("Run edit_file?", input), picked("deny"));
});

void test("a server's tool names the server, and any other tool all that it gets", async (t) => {
  const { cards, answer } = asking(t);
  const Arguments = { text: "Hello" };
  await answer("MCP Tool send?", { ServerName: "notes", ToolName: "send", Arguments });
  await answer("Run view_file?", { AbsolutePath: "/made-up/a.txt" });
  await answer("Read config.yaml");
  const tool = { kind: "server", server: "Antigravity", builtIn: true, message: "" };
  assert.deepEqual(cards, [
    {
      kind: "server",
      server: "notes",
      tool: "send",
      message: "",
      toolGets: JSON.stringify(Arguments, null, 2),
    },
    {
      ...tool,
      tool: "Run view_file?",
      toolGets: JSON.stringify({ AbsolutePath: "/made-up/a.txt" }, null, 2),
    },
    { ...tool, tool: "Read config.yaml" },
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
  assert.equal(cards.length, 2);
});
