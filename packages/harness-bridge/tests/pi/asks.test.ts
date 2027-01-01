// What the person is asked before Pi acts with their own setup (ARCHITECTURE §3.3, "User override"),
// in the shapes Pi 1.12.0 sent on 2027-01-01.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { AskAnswer, AskPerson, HarnessAsk } from "../../src/asks.ts";
import { piAsks } from "../../src/pi/asks.ts";

const YES: AskAnswer = { allowed: true };
const answering =
  (dialog: string): AskPerson =>
  () =>
    Promise.resolve({ allowed: true, answers: { dialog } });
const GOES_ON = { value: "yes" };
const NOT_ALLOWED = { value: "The person did not allow this. Go on without it." };
const NO_ANSWER = { cancelled: true };
/** Pi hears a no at once, with how to ask so that the person can be shown it. */
const isHidden = (heard: object) =>
  assert.match(JSON.stringify(heard), /^\{"value":"ApplyCalm can't show the person all that/u);

/** A run's folder, and what the person sees and Pi hears there. */
function asking(t: TestContext, person: AskPerson = () => Promise.resolve(YES)) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-pi-asks-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cards: HarnessAsk[] = [];
  const over = new AbortController();
  const { answer, ended } = piAsks((ask, gone, stands) => {
    cards.push(ask);
    return person(ask, gone, stands);
  }, "mark");
  const frame = { type: "extension_ui_request", id: "one" };
  /** An extension opens a dialog. */
  const dialog = (given: object) => answer(JSON.stringify({ ...frame, ...given }), over.signal);
  /** ApplyCalm's extension asks for a step. */
  const step = (given: object) =>
    dialog({
      method: "input",
      title: "mark",
      placeholder: JSON.stringify({ call: "call", ...given }),
    });
  const places = { cwd: root, home: join(root, "home") };
  /** Pi wants to run its own tool `tool`. */
  const pi = (tool: string, input?: object) => step({ from: "pi", tool, input, ...places });
  /** The script "one" wants to take its step `call`. */
  const taking = (call: string, tool: string, input: object) =>
    step({ from: "pi", tool, input, call, script: "one", ...places });
  return {
    cards,
    dialog,
    step,
    pi,
    taking,
    ended,
    over,
    root,
    at: (name: string) => join(root, name),
  };
}

const json = (value: unknown) => JSON.stringify(value, null, 2);
const builtIn = (tool: string, gets: object) => ({
  kind: "server",
  server: "Pi",
  builtIn: true,
  tool,
  message: "",
  toolGets: json(gets),
});

void test("a command shows its words and its folder, and any other part with all it gets", async (t) => {
  const { cards, pi, root } = asking(t);
  const more = { command: "ls", background: true };
  assert.deepEqual(await pi("bash", { command: "ls letters" }), GOES_ON);
  await pi("powershell", { command: "dir", timeout: 5 });
  await pi("bash", more);
  await pi("codemode", { code: "await tools.bash({})" });
  assert.deepEqual(cards, [
    { kind: "command", command: "ls letters", cwd: root, access: [] },
    { kind: "command", command: "dir", cwd: root, access: [] },
    builtIn("bash", more),
    builtIn("codemode", { code: "await tools.bash({})" }),
  ]);
});

void test("a step the person says no to, and one nobody answers, is a no", async (t) => {
  const no = asking(t, () => Promise.resolve({ allowed: false }));
  assert.deepEqual(await no.pi("bash", { command: "ls" }), NOT_ALLOWED);
  const failed = asking(t, () => Promise.reject(new Error("Sample card failed")));
  assert.deepEqual(await failed.pi("bash", { command: "ls" }), NOT_ALLOWED);
});

const card = (change: "add" | "update", path: string, diff: string) => ({
  kind: "files",
  changes: [{ change, path, diff }],
});

void test("a file Pi writes or changes shows the lines", async (t) => {
  const { cards, pi, at } = asking(t);
  writeFileSync(at("letter.txt"), "Dear all,\nold words\nBye");
  const edits = [
    { oldText: "Dear all", newText: "Hello" },
    { oldText: "old words", newText: "few words" },
  ];
  await pi("write", { path: at("new.txt"), content: "Hello\n" });
  await pi("write", { path: "~/new.txt", content: "Hello\n" });
  await pi("edit", { path: "letter.txt", edits });
  assert.deepEqual(cards, [
    card("add", at("new.txt"), "+Hello"),
    card("add", at("home/new.txt"), "+Hello"),
    card("update", at("letter.txt"), "-Dear all,\n-old words\n+Hello,\n+few words"),
  ]);
});

void test("a change nobody could judge is a no without a card, and Pi hears how to ask", async (t) => {
  const { cards, pi, at } = asking(t);
  writeFileSync(at("letter.txt"), "same\nsame\n");
  const path = at("letter.txt");
  const edit = { path, edits: [{ oldText: "same", newText: "other" }] };
  const write = { path, content: "Hello" };
  const asked = [
    ["edit", edit],
    ["edit", { path, edits: [] }],
    ["edit", { ...edit, replaceAll: true }],
    ["write", { ...write, mode: "0777" }],
    ["write", undefined],
    // One Pi reads these as another path than the next one does.
    ["write", { ...write, path: `@${path}` }],
    ["write", { ...write, path: at("a\u00A0letter.txt") }],
    ["write", { ...write, path: `file://${path}` }],
  ] as const;
  for (const [tool, input] of asked) isHidden(await pi(tool, input));
  assert.deepEqual(cards, []);
});

void test("a yes to a file ends when the file changes meanwhile", async (t) => {
  const run = asking(t, () => {
    writeFileSync(run.at("letter.txt"), "the person's own words\n");
    return Promise.resolve(YES);
  });
  writeFileSync(run.at("letter.txt"), "old\n");
  const input = { path: run.at("letter.txt"), content: "new\n" };
  assert.deepEqual(await run.pi("write", input), NOT_ALLOWED);
});

void test("a server's tool names the server, and an extension's the extension", async (t) => {
  const { cards, step } = asking(t);
  const input = { text: "Hello" };
  const from = (source: string, path: string) =>
    step({ from: "extension", tool: "remember", source, path, input });
  await step({ from: "server", server: "notes", tool: "send", input });
  await step({ from: "server", server: "notes", tool: "list" });
  await from("auto", "/home/sample/.pi/agent/extensions/notes.ts");
  await from("auto", "C:\\Users\\sample\\extensions\\notes\\index.ts");
  await from("npm:sample-notes@1.2.0", "/home/sample/node_modules/sample-notes/index.js");
  await step({ from: "extension", tool: "remember", input });
  const shown = { kind: "server", message: "", toolGets: json(input) };
  assert.deepEqual(cards, [
    { ...shown, server: "notes", tool: "send" },
    { kind: "server", message: "", server: "notes", tool: "list", note: "inputUnsaid" },
    { ...shown, server: "notes.ts", tool: "remember" },
    { ...shown, server: "notes/index.ts", tool: "remember" },
    { ...shown, server: "npm:sample-notes@1.2.0", tool: "remember" },
    { ...shown, server: "Pi", tool: "remember" },
  ]);
});

void test("a request in a shape ApplyCalm does not know is a no without a card", async (t) => {
  const { cards, step, dialog } = asking(t);
  isHidden(await step({ from: "elsewhere", tool: "bash" }));
  isHidden(await dialog({ method: "confirm", title: "mark" }));
  assert.deepEqual(await dialog({ method: "confirm", title: 5 }), NO_ANSWER);
  assert.deepEqual(cards, []);
});

void test("an extension of the person's own asks them, and hears a yes, a no and a choice", async (t) => {
  const ask = { method: "confirm", title: "Keep a note?", message: "It holds the form's words." };
  const yes = asking(t);
  assert.deepEqual(await yes.dialog(ask), { confirmed: true });
  const message = "Keep a note?\nIt holds the form's words.";
  assert.deepEqual(yes.cards, [{ kind: "server", server: "Pi", message }]);
  const no = asking(t, () => Promise.resolve({ allowed: false }));
  assert.deepEqual(await no.dialog(ask), NO_ANSWER);
  const choosing = asking(t, answering("Two"));
  const select = { method: "select", title: "Which one?", options: ["One", " Two "] };
  // The extension compares what it hears with its own words.
  assert.deepEqual(await choosing.dialog(select), { value: " Two " });
  const options = ["One", "Two"].map((label) => ({ label, description: "" }));
  const question = { id: "dialog", header: "", question: "Which one?", options, other: false };
  assert.deepEqual(choosing.cards, [{ kind: "questions", questions: [question] }]);
  const other = asking(t, answering("Three"));
  assert.deepEqual(await other.dialog(select), NO_ANSWER);
});

void test("the person writes the text an extension asks for", async (t) => {
  const { cards, dialog } = asking(t, answering("My note"));
  const value = { value: "My note" };
  assert.deepEqual(
    await dialog({ method: "input", title: "Your note", placeholder: "A line" }),
    value,
  );
  assert.deepEqual(await dialog({ method: "editor", title: "Your note" }), value);
  const question = { id: "dialog", header: "", options: [], other: true };
  assert.deepEqual(cards, [
    { kind: "questions", questions: [{ ...question, question: "Your note\nA line" }] },
    { kind: "questions", questions: [{ ...question, question: "Your note" }] },
  ]);
});

void test("a dialog no card can hold gets no answer", async (t) => {
  const { cards, dialog } = asking(t);
  for (const given of [
    { method: "select", title: "Which one?" },
    { method: "select", title: "Which one?", options: ["One", "One "] },
    { method: "input" },
    { method: "editor", title: "Your note", prefill: "Words to change" },
  ])
    assert.deepEqual(await dialog(given), NO_ANSWER);
  assert.deepEqual(cards, []);
});

/** A card that stays until what it waits for is gone. */
const untilGone: AskPerson = (_ask, gone) =>
  new Promise((done) => {
    if (gone.aborted) return done({ allowed: false });
    gone.addEventListener("abort", () => done({ allowed: false }), { once: true });
  });

void test("a card goes with the turn, and with an extension that stops waiting", async (t) => {
  const { cards, dialog, pi, over } = asking(t, untilGone);
  const ask = { method: "confirm", title: "Keep a note?" };
  assert.deepEqual(await dialog({ ...ask, timeout: 1 }), NO_ANSWER);
  const waiting = [dialog({ ...ask, timeout: 2 ** 40 }), pi("bash", { command: "ls" })];
  over.abort();
  assert.deepEqual(await Promise.all(waiting), [NO_ANSWER, NOT_ALLOWED]);
  assert.equal(cards.length, 3);
});

void test("a script that writes a file twice shows what the first write left", async (t) => {
  const { cards, taking, ended, at } = asking(t, () => Promise.resolve(YES));
  const path = at("letter.txt");
  const writes = ["Dear", "Hello"].map((content, step) =>
    taking(`one/${step}`, "write", { path, content: `${content}\n` }),
  );
  assert.deepEqual(await writes[0], GOES_ON);
  writeFileSync(path, "Dear\n");
  ended("one/0");
  assert.deepEqual(await writes[1], GOES_ON);
  assert.match(json(cards[1]), /Dear/u);
  ended("one");
  assert.deepEqual(await taking("one/2", "bash", { command: "ls" }), NOT_ALLOWED);
  assert.equal(cards.length, 2);
});

/** A message of the agent that takes the steps `calls`, each with its tool, all with a yes. */
async function inOneMessage(t: TestContext, calls: Readonly<Record<string, string>>) {
  const run = asking(t);
  const places = { cwd: run.root, home: join(run.root, "home") };
  const take = (call: string, tool: string) =>
    run.step({ from: "pi", ...places, call, tool, input: { command: "make letters" } });
  for (const [call, tool] of Object.entries(calls)) await take(call, tool);
  const write = (call = "one/1") =>
    run.taking(call, "write", { path: run.at("letter.txt"), content: "Hello" });
  return { ...run, take, write };
}

void test("a script's change of a file waits for a command of the same message", async (t) => {
  const { cards, write, ended, at } = await inOneMessage(t, { two: "bash", one: "codemode" });
  const change = write();
  await setImmediate();
  assert.equal(cards.length, 2);
  writeFileSync(at("letter.txt"), "Dear\n");
  ended("two");
  assert.deepEqual(await change, GOES_ON);
  assert.match(json(cards[2]), /Dear/u);
});

void test("a script's change of a file waits for no other script, which Pi can hold back", async (t) => {
  const { write } = await inOneMessage(t, { one: "codemode", two: "codemode" });
  assert.deepEqual(await write(), GOES_ON);
});

void test("a script can have the id of a step that is over", async (t) => {
  const { take, write, ended } = await inOneMessage(t, { one: "bash" });
  ended("one");
  assert.deepEqual(await write(), NOT_ALLOWED);
  await take("one", "codemode");
  assert.deepEqual(await write("one/2"), GOES_ON);
});
