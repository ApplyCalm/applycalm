// What the person is asked before OpenCode acts with their own setup (ARCHITECTURE §3.3, "User
// override"). The requests have the shapes OpenCode 2.7.0 sent for a scripted model on 2026-12-31.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk";
import type { AskAnswer, AskPerson, HarnessAsk } from "../../src/asks.ts";
import { acpAsks } from "../../src/acp/asks.ts";
import { openCodeCards } from "../../src/opencode/asks.ts";

const YES: AskAnswer = { allowed: true };
const NO: AskAnswer = { allowed: false };
const ONCE = { outcome: { outcome: "selected", optionId: "once" } };
const REJECT = { outcome: { outcome: "selected", optionId: "reject" } };
const OPTIONS: RequestPermissionRequest["options"] = [
  { optionId: "always", kind: "allow_always", name: "Always allow" },
  { optionId: "once", kind: "allow_once", name: "Allow once" },
  { optionId: "reject", kind: "reject_once", name: "Reject" },
];

/** A made-up home with a run's folder in it, and what the person sees and OpenCode hears there. */
function asking(t: TestContext, person: AskPerson = () => Promise.resolve(YES)) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-oc-asks-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const cards: HarnessAsk[] = [];
  const asks = acpAsks(
    (ask, gone, stands) => {
      cards.push(ask);
      return person(ask, gone, stands);
    },
    openCodeCards({ cwd: home, home }),
  );
  let calls = 0;
  const gone = new AbortController();
  const answer = (name: string | null, rawInput: unknown, more: object = {}, options = OPTIONS) => {
    calls += 1;
    const toolCall = { toolCallId: `call_${calls}`, name, title: name, rawInput, ...more };
    const request = { sessionId: "ses_sample", toolCall, options };
    return asks.answer(request, gone.signal);
  };
  const { refused, heard } = asks;
  const ls = { command: "ls letters", description: "List the letters", cwd: home };
  const at = (name: string) => join(home, name);
  return { home, ls, cards, answer, gone, refused, heard, at };
}

/** What OpenCode adds to each request of a helper. */
const HELPER = { _meta: { "opencode/child-session": { id: "ses_child", parentID: "ses_sample" } } };

void test("a command shows its words, its folder and why, and a yes holds once", async (t) => {
  const { at, home, ls, cards, answer, refused } = asking(t);
  assert.deepEqual(await answer("shell", ls), ONCE);
  await answer("shell", { command: "ls", workdir: "letters" });
  await answer("shell", { command: "ls", workdir: "~/notes" }, HELPER);
  // OpenCode names the turn's folder for a helper too, whatever that one works in.
  await answer("shell", ls, HELPER);
  const card = { kind: "command", command: "ls letters", access: [], reason: "List the letters" };
  assert.deepEqual(cards, [
    { ...card, cwd: home },
    { kind: "command", command: "ls", cwd: at("letters"), access: [] },
    { kind: "command", command: "ls", cwd: at("notes"), access: [] },
    card,
  ]);
  assert.equal(refused(), undefined);
});

void test("a command with a part no card has a place for shows all that it gets", async (t) => {
  const { ls, cards, answer } = asking(t);
  const inputs = [
    [{ ...ls, background: true }],
    // The tool lists only `workdir`. OpenCode 2.7.0 took a `cwd` of the model's for it all the same.
    [{ ...ls, cwd: "/made-up/project" }],
    [{ ...ls, workdir: "letters" }],
    [{ command: "ls", workdir: "studio:/work" }],
    [{ command: "ls", workdir: "letters" }, HELPER],
  ] as const;
  for (const [input, more] of inputs) assert.deepEqual(await answer("shell", input, more), ONCE);
  assert.deepEqual(
    cards,
    inputs.map(([input]) => ({
      kind: "server",
      server: "OpenCode",
      builtIn: true,
      tool: "shell",
      message: "",
      toolGets: JSON.stringify(input, null, 2),
    })),
  );
});

void test("a no picks the refusal, and says once what the agent hears of it", async (t) => {
  const { ls, answer, refused } = asking(t, () => Promise.resolve(NO));
  assert.deepEqual(await answer("shell", ls), REJECT);
  assert.equal(refused(), "The person did not allow this. Go on without it.");
  assert.equal(refused(), undefined);
  const always = OPTIONS.filter(({ kind }) => kind === "allow_always");
  assert.deepEqual(await answer("shell", ls, {}, always), { outcome: { outcome: "cancelled" } });
});

void test("a request OpenCode takes back leaves the reason of the no before it", async (t) => {
  const { ls, answer, gone, refused } = asking(
    t,
    (_ask, taken) =>
      new Promise((done) => taken.addEventListener("abort", () => done(NO), { once: true })),
  );
  const waits = answer("shell", ls);
  await answer("write", { path: "studio:/work/a.txt", content: "words" });
  gone.abort();
  assert.deepEqual(await waits, REJECT);
  assert.match(refused() ?? "", /^ApplyCalm can't show the person/u);
});

void test("a request with no choice that holds once is a no without a card", async (t) => {
  const { ls, cards, answer } = asking(t);
  const lasting = OPTIONS.filter(({ kind }) => kind !== "allow_once");
  assert.deepEqual(await answer("shell", ls, {}, lasting), REJECT);
  assert.deepEqual(cards, []);
});

void test("a card that fails is a no", async (t) => {
  const { ls, answer } = asking(t, () => Promise.reject(new Error("The window closed.")));
  assert.deepEqual(await answer("shell", ls), REJECT);
});

void test("OpenCode asks twice for one call outside its folder, and the person once", async (t) => {
  const { ls, cards, answer, heard } = asking(t);
  const same = { toolCallId: "call_same" };
  assert.deepEqual(await answer("shell", ls, same), ONCE);
  assert.deepEqual(await answer("shell", ls, same), ONCE);
  assert.equal(cards.length, 1);
  await answer("shell", { ...ls, command: "rm -r letters" }, same);
  assert.equal(cards.length, 2);
  // A call that ended took its yes with it, whatever a later one is called.
  for (const status of ["in_progress", "completed"] as const) {
    heard({ sessionUpdate: "tool_call_update", ...same, status });
    await answer("shell", { ...ls, command: "rm -r letters" }, same);
  }
  assert.equal(cards.length, 3);
});

void test("a yes is not used again once the file is another than its card was made from", async (t) => {
  const { at, cards, answer } = asking(t);
  const same = { toolCallId: "call_same" };
  const edit = { path: "letter.txt", oldString: "two", newString: "2" };
  writeFileSync(at("letter.txt"), "one\ntwo\nthree\n");
  await answer("edit", edit, same);
  await answer("edit", edit, same);
  assert.equal(cards.length, 1);
  // The card of this one reads the same, but OpenCode may have worked out the whole text before.
  writeFileSync(at("letter.txt"), "one\ntwo\nthree\nfour\n");
  await answer("edit", edit, same);
  assert.deepEqual(cards[1], cards[0]);
});

void test("a script and a person's own tool have a card for each request of one call", async (t) => {
  const { cards, answer } = asking(t);
  const same = { toolCallId: "call_same" };
  for (const [name, input] of [
    ["execute", { code: "await tools.shell({ command: 'ls' })" }],
    ["release_publish", { version: "2" }],
  ] as const) {
    await answer(name, input, same);
    await answer(name, input, same);
  }
  assert.equal(cards.length, 4);
});

void test("an edit and a new file show each line that goes and comes", async (t) => {
  const { at, cards, answer } = asking(t);
  writeFileSync(at("letter.txt"), "one\ntwo\nthree\n");
  writeFileSync(at("windows.txt"), "one\r\n# rm -r letters\r\n");
  await answer("edit", { path: "letter.txt", oldString: "two", newString: "2\n2b" });
  // The words alone would hide the line break that makes a command of a comment.
  await answer("edit", { path: at("windows.txt"), oldString: "# ", newString: "#\n" }, HELPER);
  await answer("write", { path: at("new.txt"), content: "first\nsecond\n" });
  await answer("write", { path: "~/home.txt", content: "" });
  assert.deepEqual(cards, [
    {
      kind: "files",
      changes: [{ change: "update", path: at("letter.txt"), diff: "-two\n+2\n+2b" }],
    },
    {
      kind: "files",
      changes: [
        {
          change: "update",
          path: at("windows.txt"),
          diff: "-# rm -r letters\n+#\n+rm -r letters",
        },
      ],
    },
    { kind: "files", changes: [{ change: "add", path: at("new.txt"), diff: "+first\n+second" }] },
    { kind: "files", changes: [{ change: "add", path: at("home.txt"), diff: "" }] },
  ]);
});

void test("a file written over shows what is lost, and a yes holds for that text alone", async (t) => {
  const late: { change?: () => void } = {};
  const { at, cards, answer } = asking(t, () => {
    late.change?.();
    return Promise.resolve(YES);
  });
  writeFileSync(at("letter.txt"), "Dear Ada\nold line\nBest\n");
  const input = { path: "letter.txt", content: "Dear Ada\nnew line\nBest\n" };
  assert.deepEqual(await answer("write", input), ONCE);
  assert.deepEqual(cards, [
    {
      kind: "files",
      changes: [{ change: "update", path: at("letter.txt"), diff: "-old line\n+new line" }],
    },
  ]);
  late.change = () => writeFileSync(at("letter.txt"), "Something else entirely\n");
  assert.deepEqual(await answer("write", input), REJECT);
  assert.equal(readFileSync(at("letter.txt"), "utf8"), "Something else entirely\n");
  late.change = () => writeFileSync(at("letter.txt"), "Something else once more\n");
  const edit = { path: "letter.txt", oldString: "else", newString: "new" };
  assert.deepEqual(await answer("edit", edit), REJECT);
});

void test("a change the person could not judge is a no without a card, and the agent hears why", async (t) => {
  const { at, cards, answer, refused } = asking(t);
  writeFileSync(at("picture.png"), Buffer.from([0x89, 0x50, 0x00, 0x01]));
  writeFileSync(at("a.txt"), "a “word”\r\n");
  const added = "*** Begin Patch\n*** Add File: new.txt\n+new\n*** End Patch";
  const content = [{ type: "diff", path: at("new.txt"), oldText: null, newText: "new\n" }];
  for (const [name, input, more] of [
    ["edit", { path: "a.txt", oldString: "a", newString: "b", replaceAll: true }],
    ["edit", { path: "a.txt", oldString: "", newString: "b" }],
    ["edit", { filePath: "a.txt", oldString: "a", newString: "b" }],
    // OpenCode would take these for the curly ones, and change nothing but the line's end.
    ["edit", { path: "a.txt", oldString: '"word"', newString: "word" }],
    ["edit", { path: "a.txt", oldString: "”\r\n", newString: "”\n" }],
    ["edit", { path: "missing.txt", oldString: "a", newString: "b" }],
    ["write", { path: "picture.png", content: "words" }],
    ["write", { path: "studio:/work/a.txt", content: "words" }],
    ["write", { path: "new.txt", content: "words" }, HELPER],
    ["patch", { patchText: "*** Begin Patch\n*** End Patch" }],
    ["patch", { patchText: added }, { content, ...HELPER }],
  ] as const) {
    assert.deepEqual(await answer(name, input, more), REJECT, JSON.stringify(input));
    const why = refused() ?? "";
    assert.match(why, /^ApplyCalm can't show the person/u);
    // OpenCode gives a model either edit and write or patch, so the words name no other.
    assert.equal(why.includes("this patch"), name === "patch");
  }
  assert.deepEqual(cards, []);
});

const PATCH = `*** Begin Patch
*** Update File: old.txt
@@
-three
+3
*** Add File: added.txt
+new
*** Delete File: gone.txt
*** Update File: here.txt
*** Move to: there.txt
@@
-a
+b
*** End Patch`;

void test("a patch shows each file it changes, makes, deletes and moves", async (t) => {
  const late: { change?: () => void } = {};
  const { at, cards, answer } = asking(t, () => {
    late.change?.();
    return Promise.resolve(YES);
  });
  for (const [name, text] of [
    ["old.txt", "two\nthree\n"],
    ["gone.txt", "bye\n"],
    ["here.txt", "a\n"],
  ] as const)
    writeFileSync(at(name), text);
  const diff = (name: string, oldText: string | null, newText: string) => ({
    type: "diff",
    path: at(name),
    oldText,
    newText,
  });
  const content = [
    diff("old.txt", "two\nthree\n", "two\n3\n"),
    diff("added.txt", null, "new\n"),
    diff("gone.txt", "bye\n", ""),
    diff("there.txt", "a\n", "b\n"),
  ];
  assert.deepEqual(await answer("patch", { patchText: PATCH }, { content }), ONCE);
  assert.deepEqual(cards, [
    {
      kind: "files",
      changes: [
        { change: "update", path: at("old.txt"), diff: "-three\n+3" },
        { change: "add", path: at("added.txt"), diff: "+new" },
        { change: "delete", path: at("gone.txt"), diff: "-bye" },
        { change: "update", path: at("here.txt"), movedTo: at("there.txt"), diff: "-a\n+b" },
      ],
    },
  ]);
  // One change more in the patch than OpenCode shows, or one in another file.
  assert.deepEqual(
    await answer("patch", { patchText: PATCH }, { content: content.slice(1) }),
    REJECT,
  );
  const elsewhere = [diff("other.txt", "two\nthree\n", "two\n3\n"), ...content.slice(1)];
  assert.deepEqual(await answer("patch", { patchText: PATCH }, { content: elsewhere }), REJECT);
  assert.equal(cards.length, 1);
  // OpenCode would write its whole text over what came while the person read.
  late.change = () => writeFileSync(at("old.txt"), "two\nthree\nfour\n");
  assert.deepEqual(await answer("patch", { patchText: PATCH }, { content }), REJECT);
  assert.equal(cards.length, 2);
  assert.deepEqual(await answer("patch", { patchText: PATCH }, { content }), REJECT);
  assert.equal(cards.length, 2);
});

void test("a site shows its whole address, and any other tool all that it gets", async (t) => {
  const { cards, answer } = asking(t);
  const url = "https://books.example.com/list?page=2";
  await answer("webfetch", { url, format: "text" });
  const why = { type: "content", content: { type: "text", text: "A plugin asks first." } };
  await answer("notes_add_note", { text: "sample" }, { content: [why] });
  await answer(null, undefined, { title: "external_directory", locations: [{ path: "/made-up" }] });
  assert.deepEqual(cards, [
    { kind: "command", site: url, access: [] },
    {
      kind: "server",
      server: "OpenCode",
      builtIn: true,
      tool: "notes_add_note",
      message: "A plugin asks first.",
      toolGets: '{\n  "text": "sample"\n}',
    },
    {
      kind: "server",
      server: "OpenCode",
      builtIn: true,
      tool: "external_directory",
      message: "",
      toolGets: '[\n  {\n    "path": "/made-up"\n  }\n]',
    },
  ]);
});

void test("ApplyCalm's own tools and a question to the person need no yes", async (t) => {
  const { cards, answer } = asking(t);
  assert.deepEqual(await answer("applycalm_ac_job_record", { company: "Orchard Lane" }), ONCE);
  assert.deepEqual(await answer("question", { questions: [] }), ONCE);
  assert.deepEqual(cards, []);
  await answer("applycalm_notes_add", {});
  assert.equal(cards.length, 1);
});
