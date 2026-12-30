// What the person reads for each kind of request of Claude Code's, and what it is told back.
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Schema } from "effect";
import type { AskAnswer, HarnessAsk } from "../../src/asks.ts";
import { answerClaude, claudeAsks } from "../../src/cli/claude-asks.ts";

const Told = Schema.Struct({
  behavior: Schema.Literals(["allow", "deny"]),
  message: Schema.optionalKey(Schema.String),
  updatedInput: Schema.optionalKey(Schema.Unknown),
});
const told = Schema.decodeUnknownSync(Told);

/** Asks for `tool_name` with `input`, and answers what the card showed and Claude Code was told. */
async function ask(
  tool_name: string,
  input: object,
  { more = {}, answer = { allowed: true } }: { more?: object; answer?: AskAnswer } = {},
  meanwhile: () => Promise<void> = async () => {},
) {
  const cards: HarnessAsk[] = [];
  const request = { subtype: "can_use_tool", tool_name, input, tool_use_id: "use", ...more };
  const person = async (card: HarnessAsk) => {
    cards.push(card);
    await meanwhile();
    return answer;
  };
  const reply = await answerClaude(request, { cwd: "/run", person }, new AbortController().signal);
  return { card: cards[0], told: told(reply) };
}

async function inFolder(work: (folder: string) => Promise<void>) {
  const folder = await realpath(await mkdtemp(join(tmpdir(), "claude-asks-")));
  try {
    await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

void test("a command that leaves the sandbox says so, and a helper's names no folder", async () => {
  const free = await ask("Bash", { command: "ls", dangerouslyDisableSandbox: true });
  assert.deepEqual(free.card, {
    kind: "command",
    command: "ls",
    cwd: "/run",
    access: [{ to: "write", path: "/" }, { to: "network" }],
  });
  const helper = await ask("Bash", { command: "ls" }, { more: { agent_id: "helper" } });
  assert.deepEqual(helper.card, { kind: "command", command: "ls", access: [] });
});

void test("a command that asks for more than its card says shows all that the tool gets", async () => {
  for (const more of [
    { as_root: true },
    { run_in_background: true },
    { allowed_domains: ["example.com"] },
  ]) {
    const input = { command: "ls", ...more };
    const { card } = await ask("Bash", input);
    assert.deepEqual(card, {
      kind: "server",
      server: "Claude Code",
      builtIn: true,
      tool: "Bash",
      message: "",
      toolGets: JSON.stringify(input, null, 2),
    });
  }
});

void test("a yes to a skill says that what the skill brings can run on, and why it asks", async () => {
  const reason = "This skill has hooks that can run commands for the rest of the session.";
  const { card } = await ask(
    "Skill",
    { skill: "letters" },
    { more: { title: "Use letters", decision_reason: reason } },
  );
  assert.deepEqual(card, {
    kind: "server",
    server: "Claude Code",
    builtIn: true,
    lasts: true,
    tool: "Skill",
    message: `Use letters\n${reason}`,
    toolGets: '{\n  "skill": "letters"\n}',
  });
});

void test("an edit and a new file show each line that comes and goes", () =>
  inFolder(async (folder) => {
    const path = join(folder, "letter.txt");
    const fresh = await ask("Write", { file_path: path, content: "Dear\nteam\n" });
    assert.deepEqual(fresh.card, {
      kind: "files",
      changes: [{ change: "add", path, diff: "+Dear\n+team" }],
    });
    assert.equal(fresh.told.behavior, "allow");
    await writeFile(path, "Dear\nteam\n");
    const edit = { file_path: path, old_string: "team", new_string: "all", replace_all: false };
    const edited = await ask("Edit", edit);
    assert.deepEqual(edited.card, {
      kind: "files",
      changes: [{ change: "update", path, diff: "-team\n+all" }],
    });
    assert.deepEqual(edited.told.updatedInput, edit);
    const cut = await ask("Edit", { file_path: path, old_string: "team", new_string: "" });
    assert.deepEqual(cut.card, {
      kind: "files",
      changes: [{ change: "update", path, diff: "-team" }],
    });
  }));

void test("a change the card could not show in full is refused, and the agent hears why", () =>
  inFolder(async (folder) => {
    const path = join(folder, "letter.txt");
    await writeFile(path, "Dear team\n");
    const refused = [
      await ask("Write", { file_path: path, content: "" }),
      await ask("Write", { file_path: join(folder, "new.txt"), content: "x", mode: "append" }),
      await ask("Edit", { file_path: path, old_string: "", new_string: "x" }),
      await ask("Edit", { file_path: path, old_string: "a", new_string: "b", replace_all: true }),
      await ask("Edit", { file_path: "letter.txt", old_string: "a", new_string: "b" }),
      await ask("NotebookEdit", { notebook_path: path, new_source: "" }),
    ];
    for (const { card, told: heard } of refused) {
      assert.equal(card, undefined);
      assert.equal(heard.behavior, "deny");
      assert.match(heard.message ?? "", /^ApplyCalm /u);
    }
  }));

void test("a yes to a new file no longer stands once a file is there", () =>
  inFolder(async (folder) => {
    const path = join(folder, "letter.txt");
    const input = { file_path: path, content: "Dear team" };
    const late = await ask("Write", input, {}, () => writeFile(path, "mine"));
    assert.equal(late.card?.kind, "files");
    assert.equal(late.told.behavior, "deny");
  }));

void test("a page to fetch shows its whole address", async () => {
  const url = "https://example.com/jobs?id=7";
  const { card } = await ask("WebFetch", { url, prompt: "Read the duties" });
  assert.deepEqual(card, { kind: "command", site: url, access: [] });
});

void test("a question's answer goes back under its words", async () => {
  const question = "Which letter?";
  const options = [
    { label: "Short", description: "One page" },
    { label: "Long", description: "Two pages" },
  ];
  const input = { questions: [{ question, header: "Letter", options, multiSelect: false }] };
  const answers = { [question]: "Short" };
  const { card, told: heard } = await ask("AskUserQuestion", input, {
    answer: { allowed: true, answers },
  });
  assert.deepEqual(card, {
    kind: "questions",
    questions: [{ id: question, header: "Letter", question, options, other: true }],
  });
  assert.deepEqual(heard.updatedInput, { ...input, answers });
});

void test("a question that takes several answers says so", async () => {
  const options = [{ label: "Arabic", description: "" }];
  const asked = { question: "Which languages?", header: "Languages", options };
  const input = { questions: [{ ...asked, multiSelect: true }] };
  const { card } = await ask("AskUserQuestion", input);
  assert.deepEqual(card, {
    kind: "questions",
    questions: [{ ...asked, id: asked.question, other: true, several: true }],
  });
});

void test("another server whose name starts like ApplyCalm's still asks", async () => {
  const { card } = await ask(
    "mcp__applycalm__x__send",
    {},
    { more: { mcp_server: { name: "applycalm__x" }, title: "Send it" } },
  );
  assert.deepEqual(card, {
    kind: "server",
    server: "applycalm__x",
    tool: "x__send",
    message: "Send it",
  });
});

void test("a tool of a server named like ApplyCalm's asks also where its server has no name", async () => {
  const { card } = await ask("mcp__applycalm__notes__delete", { note: 7 });
  assert.equal(card?.kind, "server");
  const { card: none, told: heard } = await ask("mcp__applycalm__ac_ping", {});
  assert.deepEqual([none, heard.behavior], [undefined, "allow"]);
});

/** What Claude Code hears where every card waits for its request to be over. */
function waitingAsks() {
  const [gone, wrote]: [AbortSignal[], string[]] = [[], []];
  const person = async (_: HarnessAsk, signal: AbortSignal): Promise<AskAnswer> => {
    gone.push(signal);
    await new Promise((over) => signal.addEventListener("abort", over));
    return { allowed: true };
  };
  const asks = claudeAsks({ cwd: "/run", person }, (line) => wrote.push(line));
  const send = (type: string, request?: object) =>
    asks.hear(JSON.stringify({ type, request_id: "one", ...(request ? { request } : {}) }));
  const input = { command: "ls" };
  const command = { subtype: "can_use_tool", tool_name: "Bash", input, tool_use_id: "use" };
  return { asks, gone, wrote, again: () => send("control_request", command), send };
}

void test("a request under the id of one that waits opens no second card, and is taken back with it", () => {
  const { gone, again, send } = waitingAsks();
  assert.ok(again());
  assert.ok(again());
  assert.equal(gone.length, 1);
  send("control_cancel_request");
  assert.equal(gone[0]?.aborted, true);
});

void test("no card opens once the turn is over", () => {
  const { asks, gone, wrote, again } = waitingAsks();
  asks.end();
  assert.ok(again());
  assert.deepEqual([gone, wrote], [[], []]);
});
