// What the person is asked before Kiro acts with their own setup (ARCHITECTURE §3.3, "User
// override"). The requests have the shapes of T3 Code's recordings of Kiro and of the code of 2.37.1.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RequestPermissionRequest, ToolCall } from "@agentclientprotocol/sdk";
import type { AskAnswer, AskPerson, HarnessAsk } from "../../src/asks.ts";
import { kiroAsks } from "../../src/cli/kiro-asks.ts";

const YES: AskAnswer = { allowed: true };
const NO: AskAnswer = { allowed: false };
const picked = (optionId: string) => ({ outcome: { outcome: "selected", optionId } });
const refusal = (rejectionReason: string) => ({
  ...picked("reject"),
  _meta: { kiro: { rejectionReason } },
});
const NOT_ALLOWED = refusal("The person did not allow this. Go on without it.");
const OPTIONS: RequestPermissionRequest["options"] = [
  { optionId: "accept", name: "Allow", kind: "allow_once" },
  { optionId: "always-accept", name: "Always allow", kind: "allow_always" },
  { optionId: "reject", name: "Deny", kind: "reject_once" },
  { optionId: "always-reject", name: "Always deny", kind: "reject_always" },
];

interface Asked {
  readonly id?: string;
  readonly title?: string;
  /** What Kiro says of the request in its own words. */
  readonly kiro?: object;
  readonly options?: RequestPermissionRequest["options"];
}

/** A run's folder, and what the person sees and Kiro hears there. */
function asking(t: TestContext, person: AskPerson = () => Promise.resolve(YES)) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-kiro-asks-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cards: HarnessAsk[] = [];
  const shown: AskPerson = (ask, gone, stands) => {
    cards.push(ask);
    return person(ask, gone, stands);
  };
  const asks = kiroAsks(shown, { ours: "applycalm-1a2b", cwd });
  /** Kiro says what a call is, and then asks for it by its id and title alone. */
  const says = (call: Omit<ToolCall, "toolCallId" | "title">, id = "call") =>
    asks.heard({ sessionUpdate: "tool_call", title: "Tool", ...call, toolCallId: id });
  const answer = ({ id = "call", title = "Tool", kiro, options = OPTIONS }: Asked) => {
    const toolCall = { toolCallId: id, status: "pending" as const, title };
    const request = { sessionId: "sess", toolCall, options, ...(kiro && { _meta: { kiro } }) };
    return asks.answer(request, new AbortController().signal);
  };
  return { cwd, cards, says, answer, heard: asks.heard, at: (name: string) => join(cwd, name) };
}
type Asking = ReturnType<typeof asking>;

const consent = (toolId: string, capability: string, resource: string) => ({
  toolId,
  consent: { capability, resource, askType: "implicit", workspaceRoot: "/made-up" },
  consentRound: 1,
});
const runs = (command: string) => ({
  ...consent("run_command", "shell", command),
  command,
});

/** Kiro asks to change a file by `toolId`, with the input it said before. */
function changing({ says, answer }: Asking, toolId: string, rawInput: object, id = "call") {
  says({ kind: "edit", status: "in_progress", rawInput }, id);
  return answer({ id, title: "Write File", kiro: consent(toolId, "fs_write", "letter.txt") });
}

void test("a command shows its words, its folder and why", async (t) => {
  const kiro = asking(t);
  const { cards, says, answer, cwd } = kiro;
  const input = {
    command: "ls letters",
    description: "List the letters",
    run_in_background: false,
  };
  says({ kind: "execute", rawInput: { ...input, timeout: 35_000 } });
  assert.deepEqual(
    await answer({ title: "ls letters", kiro: runs("ls letters") }),
    picked("accept"),
  );
  says({ kind: "execute", rawInput: { command: "ls", cwd: "/made-up/notes" } }, "two");
  await answer({ id: "two", kiro: runs("ls") });
  assert.deepEqual(cards, [
    { kind: "command", command: "ls letters", cwd, access: [], reason: "List the letters" },
    { kind: "command", command: "ls", cwd: "/made-up/notes", access: [] },
  ]);
});

void test("Kiro asks again for the folder of a command, and the person once", async (t) => {
  const { cards, says, answer, heard } = asking(t);
  const rawInput = { command: "ls", cwd: "/made-up/notes" };
  const folder = consent("list_directory", "fs_read", "/made-up/notes");
  says({ kind: "execute", rawInput });
  await answer({ kiro: runs("ls") });
  assert.deepEqual(await answer({ kiro: folder }), picked("accept"));
  assert.equal(cards.length, 1);
  // Its end takes the yes along, whatever a later call is named.
  heard({ sessionUpdate: "tool_call_update", toolCallId: "call", status: "completed" });
  says({ kind: "execute", rawInput });
  await answer({ kiro: runs("ls") });
  assert.equal(cards.length, 2);
});

void test("a command that is not the one Kiro said, or goes on alone, shows all it gets", async (t) => {
  const { cards, says, answer } = asking(t);
  const shown = [
    [{ command: "ls" }, "rm -r letters"],
    [{ command: "serve &", run_in_background: true }, "serve &"],
    [{ command: "ls", elevated: true }, "ls"],
  ] as const;
  for (const [index, [rawInput, command]] of shown.entries()) {
    says({ kind: "execute", rawInput }, `call-${index}`);
    await answer({ id: `call-${index}`, title: command, kiro: runs(command) });
  }
  assert.deepEqual(
    cards,
    shown.map(([rawInput, command]) => ({
      kind: "server",
      server: "Kiro",
      builtIn: true,
      tool: "run_command",
      message: "",
      toolGets: JSON.stringify({ ...rawInput, command }, null, 2),
    })),
  );
});

void test("a file Kiro writes, changes, adds to or deletes shows the lines", async (t) => {
  const kiro = asking(t);
  const { cards, at } = kiro;
  writeFileSync(at("letter.txt"), "Dear all,\nold words\nBye");
  const path = at("letter.txt");
  await changing(kiro, "fs_write", { path: at("new.txt"), text: "Hello\n" }, "1");
  await changing(kiro, "fs_write", { path: "letter.txt", text: "Dear all,\nnew words\nBye" }, "2");
  await changing(kiro, "str_replace", { path, oldStr: "old words", newStr: "few words" }, "3");
  await changing(kiro, "fs_append", { path, text: "PS\n" }, "4");
  await changing(kiro, "delete_file", { targetFile: path, explanation: "Done with it" }, "5");
  const card = (change: "add" | "update" | "delete", diff: string, file = path) => ({
    kind: "files",
    changes: [{ change, path: file, diff }],
  });
  assert.deepEqual(cards, [
    card("add", "+Hello", at("new.txt")),
    card("update", "-old words\n+new words"),
    card("update", "-old words\n+few words"),
    card("update", "+PS"),
    card("delete", "-Dear all,\n-old words\n-Bye"),
  ]);
});

void test("a change nobody could judge is a no, and Kiro hears how to ask", async (t) => {
  const kiro = asking(t);
  const { cards, at } = kiro;
  writeFileSync(at("letter.txt"), "same\nsame\n");
  const path = at("letter.txt");
  const inputs = [
    ["str_replace", { path, oldStr: "same", newStr: "other" }],
    ["str_replace", { path, oldStr: "same\nsame", newStr: "other", replace_all: true }],
    ["str_replace", { path: at("none.txt"), oldStr: "a", newStr: "b" }],
    ["fs_write", { path: "~/letter.txt", text: "Hello" }],
    ["fs_write", { path, text: "Hello", mode: "0777" }],
    ["fs_append", { path: at("none.txt"), text: "Hello" }],
    ["delete_file", { targetFile: at("none.txt") }],
    ["semantic_rename", { path, oldName: "a", newName: "b" }],
  ] as const;
  for (const [index, [toolId, input]] of inputs.entries()) {
    const answer = await changing(kiro, toolId, input, `call-${index}`);
    assert.match(JSON.stringify(answer), /"reject".*rejectionReason.*can't show the person/u);
  }
  // A call Kiro said nothing of has no change to show.
  const unsaid = await kiro.answer({ id: "x", kiro: consent("fs_write", "fs_write", path) });
  assert.match(JSON.stringify(unsaid), /"reject"/u);
  assert.deepEqual(cards, []);
});

void test("a yes to a file ends when the file changes meanwhile", async (t) => {
  const kiro = asking(t, () => {
    writeFileSync(join(kiro.cwd, "letter.txt"), "the person's own words\n");
    return Promise.resolve(YES);
  });
  writeFileSync(kiro.at("letter.txt"), "old\n");
  for (const [toolId, input] of [
    ["fs_write", { path: "letter.txt", text: "new\n" }],
    ["delete_file", { targetFile: "letter.txt" }],
  ] as const) {
    writeFileSync(kiro.at("letter.txt"), "old\n");
    assert.deepEqual(await changing(kiro, toolId, input, toolId), NOT_ALLOWED);
  }
});

void test("a file behind a link is named by where it is", async (t) => {
  const kiro = asking(t);
  mkdirSync(kiro.at("letters"));
  writeFileSync(kiro.at("letters/letter.txt"), "old\n");
  // The one kind of link that Windows lets anybody make.
  symlinkSync(kiro.at("letters"), kiro.at("link"), "junction");
  await changing(kiro, "fs_write", { path: "link/letter.txt", text: "new\n" });
  const changes = [
    { change: "update", path: kiro.at(join("letters", "letter.txt")), diff: "-old\n+new" },
  ];
  assert.deepEqual(kiro.cards, [{ kind: "files", changes }]);
});

void test("ApplyCalm's own tools ask nothing, and another server's show what they get", async (t) => {
  const { cards, says, answer } = asking(t);
  const ours = consent("tool_call", "mcp", "applycalm-1a2b/ac_ping");
  assert.deepEqual(
    await answer({ title: "@applycalm-1a2b/ac_ping", kiro: ours }),
    picked("accept"),
  );
  assert.deepEqual(cards, []);
  // The person can have a server by the plain name, and one can hold a tool of any name.
  const others = [
    ["applycalm", "ac_ping"],
    ["applycalm-1a2b", "send"],
    ["notes", "applycalm-1a2b/ac_ping"],
  ] as const;
  for (const [server, tool] of others) {
    const rawInput = { tool_id: `${server}::${tool}`, arguments: { text: "Hello" } };
    says({ rawInput }, tool);
    await answer({ id: tool, kiro: consent("tool_call", "mcp", `${server}/${tool}`) });
  }
  assert.deepEqual(
    cards,
    others.map(([server, tool]) => ({
      kind: "server",
      server,
      tool,
      message: "",
      toolGets: JSON.stringify({ text: "Hello" }, null, 2),
    })),
  );
});

void test("a page shows its address, and any other tool all that it gets", async (t) => {
  const { cards, says, answer } = asking(t);
  says({ kind: "fetch", rawInput: { url: "https://example.com/a", mode: "full" } }, "one");
  await answer({ id: "one", kiro: consent("web_fetch", "web_fetch", "https://example.com/a") });
  says({ kind: "read", rawInput: { path: "/made-up/a.txt" } }, "two");
  await answer({ id: "two", title: "Read File", kiro: consent("read_file", "fs_read", "a.txt") });
  // With nothing said of the call, the card has what Kiro names in the request.
  await answer({ id: "three", title: "Skill", kiro: consent("skill", "skill", "letters") });
  const tool = { kind: "server", server: "Kiro", builtIn: true, message: "" };
  assert.deepEqual(cards, [
    { kind: "command", site: "https://example.com/a", access: [] },
    { ...tool, tool: "read_file", toolGets: JSON.stringify({ path: "/made-up/a.txt" }, null, 2) },
    { ...tool, tool: "skill", toolGets: JSON.stringify({ skill: "letters" }, null, 2) },
  ]);
});

const review = (...files: readonly (readonly [path: string, toolCallId: string])[]) => ({
  type: "turn_approval",
  files: files.map(([path, toolCallId]) => ({ path, toolCallId })),
});

void test("the review at the end asks only for changes the person has not seen", async (t) => {
  const kiro = asking(t);
  const { cards, answer, heard, at } = kiro;
  const end = { id: "turn_approval_1", title: "Review changes", options: OPTIONS };
  await changing(kiro, "fs_write", { path: "a.txt", text: "Hello\n" }, "seen");
  heard({ sessionUpdate: "tool_call_update", toolCallId: "seen", status: "completed" });
  assert.deepEqual(await answer({ ...end, kiro: review([at("a.txt"), "seen"]) }), picked("accept"));
  assert.equal(cards.length, 1);
  const unseen = review([at("a.txt"), "seen"], [at("b.txt"), "by-their-rule"]);
  await answer({ ...end, kiro: unseen });
  assert.deepEqual(cards.slice(1), [
    {
      kind: "server",
      server: "Kiro",
      builtIn: true,
      tool: "Review changes",
      message: "",
      toolGets: JSON.stringify([at("a.txt"), at("b.txt")], null, 2),
    },
  ]);
  // One that lists no files at all is asked about too.
  await answer({ ...end, kiro: { type: "turn_approval" } });
  assert.equal(cards.length, 3);
});

void test("a refused change is not one the person has seen allowed", async (t) => {
  const kiro = asking(t, () => Promise.resolve(NO));
  assert.deepEqual(
    await changing(kiro, "fs_write", { path: "a.txt", text: "Hello\n" }, "refused"),
    NOT_ALLOWED,
  );
  await kiro.answer({ id: "turn_approval_1", kiro: review([kiro.at("a.txt"), "refused"]) });
  assert.equal(kiro.cards.length, 2);
});

void test("a question of the person's hook shows its words and choices", async (t) => {
  const reason = "The hook wants a look at this command first.";
  const answers = ["Run it", "Deny"].map((label) => ({ allowed: true, answers: { ask: label } }));
  const { cards, says, answer } = asking(t, () => Promise.resolve(answers.shift() ?? NO));
  const options: RequestPermissionRequest["options"] = [
    { optionId: "later", name: "Ask me later", kind: "allow_once" },
    { optionId: "run", name: "Run it", kind: "allow_once" },
    { optionId: "deny", name: "Deny", kind: "reject_once" },
  ];
  says({ _meta: { kiro: { hookConfirm: { question: reason } } } }, "ask");
  assert.deepEqual(await answer({ id: "ask", title: "The hook…", options }), picked("run"));
  assert.deepEqual(await answer({ id: "ask", title: "The hook…", options }), picked("deny"));
  // With no answer it is a no, by the choice that says so.
  const none = await answer({ id: "ask", title: "The hook…", options });
  assert.deepEqual(none.outcome, { outcome: "selected", optionId: "deny" });
  assert.deepEqual(cards[0], {
    kind: "questions",
    questions: [
      {
        id: "ask",
        header: "",
        question: reason,
        options: options.map(({ name }) => ({ label: name, description: "" })),
        other: false,
      },
    ],
  });
});
