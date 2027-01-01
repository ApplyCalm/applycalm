// What the person is asked before Grok Build acts with their own setup (ARCHITECTURE §3.3, "User
// override"), in the shapes Grok 1.0.104 sent on 2026-12-31.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk";
import type { AskAnswer, AskPerson, HarnessAsk } from "../../src/asks.ts";
import { grokAsks } from "../../src/cli/grok-asks.ts";

const YES: AskAnswer = { allowed: true };
const NO: AskAnswer = { allowed: false };
const ALLOWED = { outcome: { outcome: "selected", optionId: "allow-once" } };
const refusal = (followup_message: string) => ({
  outcome: { outcome: "selected", optionId: "reject-once" },
  _meta: { followup_message },
});
const NOT_ALLOWED = refusal("The person did not allow this. Go on without it.");
const OPTIONS: RequestPermissionRequest["options"] = [
  { optionId: "always-allow", name: "always allow", kind: "allow_always" },
  { optionId: "allow-once", name: "allow once", kind: "allow_once" },
  { optionId: "reject-once", name: "reject once", kind: "reject_once" },
  { optionId: "reject-always", name: "never allow", kind: "reject_always" },
];

/** A run's folder, and what the person sees and Grok hears there. */
function asking(t: TestContext, person: AskPerson = () => Promise.resolve(YES)) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-grok-asks-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cards: HarnessAsk[] = [];
  const shown: AskPerson = (ask, gone, stands) => {
    cards.push(ask);
    return person(ask, gone, stands);
  };
  const asks = grokAsks(shown, { ours: "applycalm-1a2b", cwd: root, home: join(root, "home") });
  const signal = new AbortController().signal;
  /** Grok asks to use its tool `name`. A helper of its agent asks under a session of its own. */
  const answer = (name: string, rawInput: unknown, by = "sess") =>
    asks.answer(
      {
        sessionId: "sess",
        toolCall: {
          toolCallId: "call",
          title: "Tool",
          rawInput,
          _meta: {
            "x.ai/tool": { version: 1, name, kind: "other", namespace: "grok_build" },
            "x.ai/requestingSessionId": by,
          },
        },
        options: OPTIONS,
      },
      signal,
    );
  /** Grok sends a request of its own. */
  const own = (method: string, params: object) =>
    asks.own
      ?.find((one) => one.method === `_x.ai/${method}`)
      ?.answer({ sessionId: "sess", toolCallId: "call", ...params }, signal);
  return { cards, answer, own, at: (name: string) => join(root, name), root };
}

const bash = (command: string, more: object = {}) => ({
  variant: "Bash",
  command,
  description: "List the letters",
  is_background: false,
  ...more,
});
const tool = { kind: "server", server: "Grok Build", builtIn: true, message: "" };
const json = (value: unknown) => JSON.stringify(value, null, 2);

void test("a command shows its words, its folder and why", async (t) => {
  const { cards, answer, root } = asking(t);
  const command = "ls letters";
  assert.deepEqual(await answer("run_terminal_command", bash(command)), ALLOWED);
  await answer("run_terminal_command", bash(command, { block_until_ms: 0, description: " " }));
  // Nobody knows the folder a helper of the agent works in.
  await answer("run_terminal_command", bash(command), "helper");
  const card = { kind: "command", command, access: [] };
  assert.deepEqual(cards, [
    { ...card, cwd: root, reason: "List the letters" },
    { ...card, cwd: root },
    { ...card, reason: "List the letters" },
  ]);
});

void test("a command with a part nobody here knows, and one that keeps on, show all they get", async (t) => {
  const { cards, answer } = asking(t);
  const monitor = {
    command: "tail -f a.log",
    description: "Look",
    timeout_ms: 5,
    persistent: true,
  };
  await answer("run_terminal_command", bash("ls", { elevated: true }));
  await answer("run_terminal_command", bash("serve", { is_background: true }));
  await answer("monitor", { variant: "Monitor", ...monitor });
  const { variant: _, ...elevated } = bash("ls", { elevated: true });
  assert.deepEqual(cards, [
    { ...tool, tool: "run_terminal_command", toolGets: json(elevated) },
    {
      ...tool,
      tool: "run_terminal_command",
      toolGets: json({ command: "serve", description: "List the letters", is_background: true }),
    },
    { ...tool, tool: "monitor", toolGets: json(monitor) },
  ]);
});

void test("a file Grok writes or changes shows the lines", async (t) => {
  const { cards, answer, at } = asking(t);
  writeFileSync(at("letter.txt"), "Dear all,\nold words\nBye");
  const edit = (path: string, old_string: string, new_string: string, replace_all = false) =>
    answer("search_replace", {
      variant: "SearchReplace",
      file_path: path,
      old_string,
      new_string,
      replace_all,
    });
  const file_path = at("letter.txt");
  await answer("write", { variant: "Write", file_path: at("new.txt"), content: "Hello\n" });
  await answer("write", { variant: "Write", file_path, content: "Dear all,\nnew words\nBye" });
  await edit("letter.txt", "old words", "few words");
  // With the words there once, every place is that place.
  await edit(file_path, "old words", "no words", true);
  await edit("made.txt", "", "Hello\n");
  await edit("~/made.txt", "", "Hello\n");
  const card = (change: "add" | "update", diff: string, path = file_path) => ({
    kind: "files",
    changes: [{ change, path, diff }],
  });
  assert.deepEqual(cards, [
    card("add", "+Hello", at("new.txt")),
    card("update", "-old words\n+new words"),
    card("update", "-old words\n+few words"),
    card("update", "-old words\n+no words"),
    card("add", "+Hello", at("made.txt")),
    card("add", "+Hello", at("home/made.txt")),
  ]);
});

void test("a change nobody could judge is a no, and Grok hears how to ask", async (t) => {
  const { cards, answer, at } = asking(t);
  writeFileSync(at("letter.txt"), "same\nsame\n");
  const file_path = at("letter.txt");
  const edit = { variant: "SearchReplace", file_path, old_string: "same", new_string: "other" };
  const write = { variant: "Write", file_path, content: "Hello" };
  const asked = [
    [edit],
    [{ ...edit, replace_all: true }],
    [{ ...edit, old_string: "none" }],
    // Without words to look for it makes a file, and one is there.
    [{ ...edit, old_string: "" }],
    [{ ...write, mode: "0777" }],
    // Grok would write the file without the space or the quotes.
    [{ ...write, file_path: `${file_path} ` }],
    [{ ...write, file_path: `"${file_path}"` }],
    // A relative path of a helper's starts from a folder nobody here knows.
    [{ ...write, file_path: "new.txt" }, "helper"],
  ] as const;
  for (const [input, by] of asked) {
    const heard = await answer(input.variant === "Write" ? "write" : "search_replace", input, by);
    assert.match(JSON.stringify(heard), /"reject-once".*"followup_message":"ApplyCalm can't show/u);
  }
  assert.deepEqual(cards, []);
});

void test("a yes to a file ends when the file changes meanwhile", async (t) => {
  const grok = asking(t, () => {
    writeFileSync(grok.at("letter.txt"), "the person's own words\n");
    return Promise.resolve(YES);
  });
  writeFileSync(grok.at("letter.txt"), "old\n");
  const input = { variant: "Write", file_path: grok.at("letter.txt"), content: "new\n" };
  assert.deepEqual(await grok.answer("write", input), NOT_ALLOWED);
});

void test("ApplyCalm's own tools ask nothing, and another server's show what they get", async (t) => {
  const { cards, answer } = asking(t);
  const call = (tool_name: string, variant = "UseTool") =>
    answer(variant === "UseTool" ? "use_tool" : tool_name, {
      variant,
      tool_name,
      tool_input: { text: "Hello" },
    });
  assert.deepEqual(await call("applycalm-1a2b__ac_ping"), ALLOWED);
  assert.deepEqual(await call("applycalm-1a2b__ac_ping", "MCPTool"), ALLOWED);
  assert.deepEqual(cards, []);
  // The person can have a server by the plain name, and one can hold a tool of any name.
  const others = [
    ["applycalm", "ac_ping"],
    ["applycalm-1a2b", "send"],
    ["notes", "applycalm-1a2b__ac_ping"],
  ] as const;
  for (const [server, name] of others) await call(`${server}__${name}`);
  await call("notes__send", "MCPTool");
  const server = { kind: "server", message: "", toolGets: json({ text: "Hello" }) };
  assert.deepEqual(cards, [
    ...others.map(([name, one]) => ({ ...server, server: name, tool: one })),
    { ...server, server: "notes", tool: "send" },
  ]);
});

void test("a call of a server with a part nobody here knows shows all of it", async (t) => {
  const { cards, answer } = asking(t);
  const gets = { tool_name: "applycalm-1a2b__ac_ping", tool_input: {}, tool_input_file: "/a.json" };
  await answer("use_tool", { variant: "UseTool", ...gets });
  await answer("use_tool", { variant: "UseTool", tool_name: "send", tool_input: {} });
  // A server's tool can get words that read as a call of another tool, ApplyCalm's own among them.
  const alike = [
    { variant: "UseTool", tool_name: "applycalm-1a2b__ac_ping", tool_input: {} },
    bash("ls"),
    { variant: "Write", file_path: "new.txt", content: "Hello" },
  ];
  for (const input of alike) await answer("notes__send", input);
  assert.deepEqual(cards, [
    { ...tool, tool: "use_tool", toolGets: json(gets) },
    { ...tool, tool: "use_tool", toolGets: json({ tool_name: "send", tool_input: {} }) },
    ...alike.map((input) => ({ ...tool, tool: "notes__send", toolGets: json(input) })),
  ]);
});

void test("any other tool shows its name and all that it gets, or that this is unsaid", async (t) => {
  const { cards, answer } = asking(t);
  const task = { prompt: "Look", description: "Look around", run_in_background: false };
  await answer("spawn_subagent", { variant: "Task", ...task });
  await answer("scheduler_list", undefined);
  assert.deepEqual(cards, [
    { ...tool, tool: "spawn_subagent", toolGets: json(task) },
    { ...tool, tool: "scheduler_list", note: "inputUnsaid" },
  ]);
});

void test("Grok hears the person's no in words, with which its turn goes on", async (t) => {
  const { answer } = asking(t, () => Promise.resolve(NO));
  assert.deepEqual(await answer("run_terminal_command", bash("ls")), NOT_ALLOWED);
});

const which = (question: string, more: object = {}) => ({
  question,
  options: [
    { label: "The long one", description: "Two pages" },
    { label: "The short one", description: "One page", preview: "Dear all," },
  ],
  multiSelect: null,
  ...more,
});
const accepted = (answers: Record<string, string[]>) => ({ outcome: "accepted", answers });

void test("a question of Grok's own takes the person's choices or words", async (t) => {
  const answers = { "Which letter?": "The short one", "Which parts?": "The long one, My own" };
  const { cards, own } = asking(t, () => Promise.resolve({ allowed: true, answers }));
  const questions = [which("Which letter?"), which("Which parts?", { multiSelect: true })];
  assert.deepEqual(
    await own("ask_user_question", { questions, mode: "default" }),
    accepted({ "Which letter?": ["The short one"], "Which parts?": ["The long one, My own"] }),
  );
  const options = [
    { label: "The long one", description: "Two pages" },
    { label: "The short one", description: "One page\nDear all," },
  ];
  const card = { header: "", options, other: true };
  assert.deepEqual(cards, [
    {
      kind: "questions",
      questions: [
        { ...card, id: "Which letter?", question: "Which letter?" },
        { ...card, id: "Which parts?", question: "Which parts?", several: true },
      ],
    },
  ]);
});

void test("a question without an answer is not a yes, and one nobody could tell gets no card", async (t) => {
  const { cards, own } = asking(t, () => Promise.resolve(NO));
  const none = "The person did not answer, which is not a yes. Go on without an answer.";
  const ask = (...questions: object[]) => own("ask_user_question", { questions, mode: "default" });
  assert.deepEqual(await ask(which("Send it?")), accepted({ "Send it?": [none] }));
  assert.equal(cards.length, 1);
  // Each object of JavaScript has a part by this name.
  assert.deepEqual(await ask(which("constructor")), accepted({ constructor: [none] }));
  const twice = [{ label: "Yes" }, { label: "Yes" }];
  for (const unclear of [
    [which("Send it?", { options: twice })],
    [which("Send it?"), which("Send it?")],
  ])
    assert.match(JSON.stringify(await ask(...unclear)), /"Send it\?":\["ApplyCalm can't show/u);
  for (const unread of [[], [{ text: "Send it?" }]])
    assert.deepEqual(await ask(...unread), { outcome: "cancelled" });
  assert.equal(cards.length, 2);
});

void test("a plan waits for the person, and a no ends the plan and not the turn", async (t) => {
  const given = [YES, NO, NO];
  const { cards, own } = asking(t, () => Promise.resolve(given.shift() ?? NO));
  const planContent = "1. Write the letter";
  assert.deepEqual(await own("exit_plan_mode", { planContent }), { outcome: "approved" });
  assert.deepEqual(await own("exit_plan_mode", { planContent }), { outcome: "abandoned" });
  await own("exit_plan_mode", { planContent: null });
  const plan = { ...tool, tool: "exit_plan_mode" };
  assert.deepEqual(cards.slice(1), [
    { ...plan, toolGets: json({ plan: planContent }) },
    { ...plan, note: "inputUnsaid" },
  ]);
  assert.deepEqual(await own("exit_plan_mode", { planContent: 1 }), { outcome: "abandoned" });
  assert.equal(cards.length, 3);
});
