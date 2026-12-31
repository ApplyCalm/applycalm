// What the person is asked before Kiro acts with their own setup (ARCHITECTURE §3.3, "User
// override").
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk";
import {
  asking,
  changing,
  consent,
  NO,
  NOT_ALLOWED,
  OPTIONS,
  picked,
  runs,
  YES,
} from "./kiro-asking.ts";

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
  says({ kind: "execute", rawInput: { command: "ls", cwd: "../.." } }, "three");
  await answer({ id: "three", kiro: runs("ls") });
  assert.deepEqual(cards, [
    { kind: "command", command: "ls letters", cwd, access: [], reason: "List the letters" },
    { kind: "command", command: "ls", cwd: "/made-up/notes", access: [] },
    { kind: "command", command: "ls", cwd: join(cwd, "..", ".."), access: [] },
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
    // Nobody here knows for sure where that is.
    [{ command: "ls", cwd: "~/letters" }, "ls"],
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
    {
      ...tool,
      tool: "skill",
      toolGets: JSON.stringify({ skill: "letters" }, null, 2),
      note: "inputUnsaid",
    },
  ]);
});

void test("a server's tool that Kiro calls by itself shows its input as it is", async (t) => {
  const { cards, says, answer } = asking(t);
  const inputs = [
    { command: "purge", arguments: { all: true } },
    { arguments: {} },
    { tool_id: "notes::list", arguments: {} },
    { tool_id: "notes::send", arguments: {}, all: true },
    { tool_id: "notes::send", arguments: { text: "Hello" } },
  ];
  for (const [index, rawInput] of inputs.entries()) {
    says({ rawInput }, `call-${index}`);
    await answer({ id: `call-${index}`, kiro: consent("notes::send", "mcp", "notes/send") });
  }
  await answer({ id: "unsaid", kiro: consent("tool_call", "mcp", "notes/send") });
  const tool = { kind: "server", server: "notes", tool: "send", message: "" };
  assert.deepEqual(cards, [
    ...inputs.map((input) => ({ ...tool, toolGets: JSON.stringify(input, null, 2) })),
    { ...tool, note: "inputUnsaid" },
  ]);
});

void test("a card says command only where Kiro does, and has its words all the same", async (t) => {
  const { cards, says, answer } = asking(t);
  await answer({ kiro: runs("rm -r letters") });
  says({ rawInput: { command: "ls" } }, "other");
  await answer({ id: "other", kiro: { toolId: "notes::run" } });
  const tool = { kind: "server", server: "Kiro", builtIn: true, message: "" };
  const words = { shell: "rm -r letters", command: "rm -r letters" };
  assert.deepEqual(cards, [
    {
      ...tool,
      tool: "run_command",
      toolGets: JSON.stringify(words, null, 2),
      note: "inputUnsaid",
    },
    { ...tool, tool: "notes::run", toolGets: JSON.stringify({ command: "ls" }, null, 2) },
  ]);
});

const review = (...files: readonly (readonly [path: string, toolCallId: string])[]) => ({
  type: "turn_approval",
  files: files.map(([path, toolCallId]) => ({ path, toolCallId })),
});

const reviewed = (gets: unknown) => ({
  kind: "server",
  server: "Kiro",
  builtIn: true,
  tool: "Review changes",
  message: "",
  toolGets: JSON.stringify(gets, null, 2),
  // Kiro takes back what the person allowed too.
  note: "undoesTurn",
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
  assert.deepEqual(cards.slice(1), [reviewed([at("a.txt"), at("b.txt")])]);
  // One that lists no files at all is asked about too.
  await answer({ ...end, kiro: { type: "turn_approval" } });
  assert.equal(cards.length, 3);
});

void test("the review counts no card but that of a change, and shows a list it can't read", async (t) => {
  const kiro = asking(t);
  const { cards, says, answer, at } = kiro;
  const end = { id: "turn_approval_1", title: "Review changes", options: OPTIONS };
  // Kiro asked about the folder of this call, and the person's rule let its change through.
  says({ kind: "edit", rawInput: { path: at("a.txt"), text: "Hello\n" } }, "read");
  await answer({ id: "read", kiro: consent("fs_write", "fs_read", kiro.cwd) });
  const files = [{ path: at("a.txt"), lines: 3 }];
  await answer({ ...end, kiro: review([at("a.txt"), "read"]) });
  await answer({ ...end, kiro: { type: "turn_approval", files } });
  assert.deepEqual(cards.slice(1), [reviewed([at("a.txt")]), reviewed(files)]);
});

void test("a request whose own words nobody can read is a no without a card", async (t) => {
  const { cards, answer } = asking(t);
  const unread = [
    { toolId: "run_command", command: ["rm", "-r", "letters"] },
    { ...consent("fs_write", "fs_write", "a.txt"), consent: "fs_write" },
    "fs_write",
  ];
  for (const kiro of unread) {
    const heard = await answer({ title: "Is this fine?", kiro });
    assert.match(JSON.stringify(heard), /"reject".*rejectionReason.*does not know/u);
  }
  assert.deepEqual(cards, []);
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
  // A no would send the agent back to work, so no answer is not a no.
  const none = await answer({ id: "ask", title: "The hook…", options });
  assert.deepEqual(none, { outcome: { outcome: "cancelled" } });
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

void test("a question about a tool or a hook names it, and all that is blocked", async (t) => {
  const { cards, says, answer } = asking(t);
  const properties = ["No public bucket", "Backups stay on"];
  const asks = [
    { hookAsk: { kind: "pre-tool-use", toolName: "run_command", reason: "Please confirm" } },
    { hookConfirm: { kind: "stop", hookName: "Read it again", question: "Go on?" } },
    {
      safetyOverride: {
        toolName: "deploy",
        reason: "Blocked: No public bucket",
        blockedProperties: properties,
      },
    },
  ];
  for (const [index, kiro] of asks.entries()) {
    says({ _meta: { kiro } }, `ask-${index}`);
    await answer({ id: `ask-${index}`, title: "The first words…" });
  }
  assert.deepEqual(
    cards.map((card) =>
      card.kind === "questions"
        ? card.questions.map(({ header, question }) => [header, question])
        : [],
    ),
    [
      [["run_command", "Please confirm"]],
      [["Read it again", "Go on?"]],
      [["deploy", "Blocked: No public bucket\nBackups stay on"]],
    ],
  );
});

void test("a question with choices nobody can tell apart gets no answer", async (t) => {
  const { cards, answer } = asking(t);
  const options: RequestPermissionRequest["options"] = [
    { optionId: "1", name: "Yes", kind: "allow_once" },
    { optionId: "2", name: "Yes", kind: "allow_once" },
    { optionId: "3", name: "No", kind: "reject_once" },
  ];
  const none = await answer({ id: "ask", title: "Which one?", options });
  assert.deepEqual(none, { outcome: { outcome: "cancelled" } });
  // One with no yes among its choices is the person's to answer too.
  const refusals = options.slice(2);
  await answer({ id: "ask", title: "Stop here?", options: refusals });
  assert.equal(cards.length, 1);
});

const answered = (answer: string) => ({ action: "answered", answer });

void test("a question of Kiro's own takes the person's words, and none is not a yes", async (t) => {
  const given = ["The short one", " Write a new one ", " "].map((ask) => ({
    allowed: true,
    answers: { ask },
  }));
  const { cards, question } = asking(t, () => Promise.resolve(given.shift() ?? NO));
  const options = [{ title: "The long one", description: "Two pages" }, { title: "The short one" }];
  const which = { sessionId: "sess", toolCallId: "ask", question: "Which letter?", options };
  assert.deepEqual(await question(which), answered("The short one"));
  assert.deepEqual(await question({ ...which, options: [] }), answered("Write a new one"));
  // Kiro would tell the agent that the person is ready to go on.
  const none = answered("The person did not answer, which is not a yes. Go on without an answer.");
  assert.deepEqual([await question(which), await question(which)], [none, none]);
  const card = { id: "ask", header: "", question: "Which letter?", other: true };
  const choices = [
    { label: "The long one", description: "Two pages" },
    { label: "The short one", description: "" },
  ];
  assert.deepEqual(cards.slice(0, 2), [
    { kind: "questions", questions: [{ ...card, options: choices }] },
    { kind: "questions", questions: [{ ...card, options: [] }] },
  ]);
  for (const unclear of [
    { ...which, question: " " },
    { ...which, options: [options[0], options[0]] },
  ])
    assert.match(JSON.stringify(await question(unclear)), /answered.*can't show the person/u);
  assert.match(JSON.stringify(await question({ text: "Which?" })), /can't show the person/u);
  assert.equal(cards.length, 4);
});

void test("a hook's command shows its words", async (t) => {
  const { cards, answer } = asking(t);
  const title = "node check.mjs";
  await answer({ title, kiro: { hookName: "Check it", command: title } });
  assert.deepEqual(cards, [{ kind: "command", command: title, access: [] }]);
});
