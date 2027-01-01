// Claude Code with the person's own setup (ARCHITECTURE §3.3, "User override"): it starts without
// the lockdown, asks the person before it acts, and does only what they said yes to. The lines are
// the ones Claude Code 2.1.358 printed for a scripted model on 2026-12-30.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Schema } from "effect";
import type { AskAnswer, AskPerson, HarnessAsk } from "../../src/asks.ts";
import { withTool } from "./tool.ts";

const LOCKS = [
  "--strict-mcp-config",
  "--disable-slash-commands",
  "--no-chrome",
  "--permission-mode",
  "--setting-sources",
  "--tools",
  "--system-prompt-file",
];
const asked = (request_id: string, tool_name: string, input: object, more: object = {}) => ({
  type: "control_request",
  request_id,
  request: { subtype: "can_use_tool", tool_name, input, tool_use_id: `use-${request_id}`, ...more },
});
const COMMAND = { command: "ls letters", description: "List the letters" };

const Answered = Schema.Struct({
  type: Schema.Literal("control_response"),
  response: Schema.Struct({
    subtype: Schema.String,
    request_id: Schema.String,
    response: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
    error: Schema.optionalKey(Schema.String),
  }),
});
const answersIn = (kept: string) =>
  kept
    .trim()
    .split("\n")
    .map((line) => Schema.decodeUnknownSync(Schema.fromJsonString(Answered))(line).response);

/** Runs a turn in which Claude Code prints `rounds`, and what the person saw and it was told. */
async function turnAsking(
  rounds: readonly (readonly object[])[],
  person?: AskPerson,
  scenario = "asks",
) {
  const cards: HarnessAsk[] = [];
  const asks: AskPerson | undefined =
    person &&
    ((ask, gone, stands) => {
      cards.push(ask);
      return person(ask, gone, stands);
    });
  return withTool(
    "claude",
    async (tool) => {
      const folder = join(tool.cwd, "..");
      writeFileSync(join(folder, "asks"), JSON.stringify(rounds));
      const end = await tool.run(scenario);
      return { end, cards, answers: answersIn(await tool.kept("answers")), cwd: tool.cwd };
    },
    { ownSetup: true, ...(asks ? { asks } : {}) },
  );
}
const commandsAlone: AskPerson = async (ask) => ({ allowed: ask.kind === "command" });
const says = (answer: AskAnswer) => async () => answer;

void test("with the person's own setup Claude Code starts with their tools, servers and prompt beside ApplyCalm's", () =>
  withTool(
    "claude",
    async (tool) => {
      writeFileSync(join(tool.cwd, "..", "asks"), "[]");
      assert.equal(await tool.run("asks"), "completed");
      const given = await tool.lastArgs();
      assert.deepEqual(
        LOCKS.filter((flag) => given.includes(flag)),
        [],
      );
      const line = given.join(" ");
      assert.match(line, /--allowedTools mcp__applycalm /u);
      assert.match(line, /--append-system-prompt-file \S+prompt\.md/u);
      assert.match(line, /--permission-prompt-tool stdio/u);
      // Neither the CV in the chat nor what the agent is asked goes to a file or a server of theirs.
      assert.ok(given.includes("--no-session-persistence"));
      // The person's settings can set variables over the ones a program starts with, and not over these.
      const settings: unknown = JSON.parse(given[given.indexOf("--settings") + 1] ?? "");
      assert.deepEqual(settings, {
        env: {
          CLAUDE_CODE_ENABLE_TELEMETRY: "0",
          CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
          CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR: "1",
        },
      });
      const env = await tool.kept("run-env");
      assert.ok(!env.includes("OPENAI_API_KEY"));
      // A person's own --settings takes the place of these, so the folder is held here too.
      assert.ok(env.includes('"CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR":"1"'));
    },
    { ownSetup: true },
  ));

void test("a search of Claude Code stays locked with the person's own setup on", () =>
  withTool(
    "claude",
    async (tool) => {
      assert.equal(await tool.search("opus"), "completed");
      const given = await tool.lastArgs();
      assert.deepEqual(
        LOCKS.filter((flag) => !given.includes(flag)),
        [],
      );
      assert.ok(!given.includes("--permission-prompt-tool"));
    },
    { ownSetup: true },
  ));

void test("each thing Claude Code asks waits for the person, and only a yes lets it act", async () => {
  const { end, cards, answers, cwd } = await turnAsking(
    [
      [
        asked("one", "Bash", COMMAND, {
          description: "List the letters",
          permission_suggestions: [
            { type: "setMode", mode: "acceptEdits", destination: "session" },
          ],
        }),
      ],
      [asked("two", "mcp__notes__delete", { note: 7 }, { mcp_server: { name: "notes" } })],
    ],
    commandsAlone,
  );
  assert.equal(end, "completed");
  assert.deepEqual(cards, [
    { kind: "command", command: "ls letters", cwd, access: [], reason: "List the letters" },
    {
      kind: "server",
      server: "notes",
      tool: "delete",
      message: "",
      toolGets: '{\n  "note": 7\n}',
    },
  ]);
  // A yes takes none of the lasting rules Claude Code offers.
  assert.deepEqual(answers, [
    {
      subtype: "success",
      request_id: "one",
      response: { behavior: "allow", updatedInput: COMMAND, toolUseID: "use-one" },
    },
    {
      subtype: "success",
      request_id: "two",
      response: {
        behavior: "deny",
        message: "The person did not allow this. Go on without it.",
        toolUseID: "use-two",
      },
    },
  ]);
});

void test("two requests at once each get their own answer, and one Claude Code takes back gets none", async () => {
  const late = Promise.withResolvers<AskAnswer>();
  const gone: AbortSignal[] = [];
  const { answers } = await turnAsking(
    [
      [
        asked("first", "Bash", { command: "one" }),
        { type: "control_cancel_request", request_id: "first" },
        asked("second", "Bash", { command: "two" }),
      ],
    ],
    async (ask, signal) => {
      gone.push(signal);
      if (ask.kind === "command" && ask.command === "one") return late.promise;
      late.resolve({ allowed: true });
      return { allowed: true };
    },
  );
  assert.deepEqual(
    answers.map(({ request_id }) => request_id),
    ["second"],
  );
  assert.equal(answers[0]?.response?.["behavior"], "allow");
  assert.equal(answers[0]?.response?.["toolUseID"], "use-second");
  assert.equal(gone[0]?.aborted, true);
});

void test("a request with nobody to ask, a card that fails and a request of an unknown kind are each a no", async () => {
  const command = asked("one", "Bash", COMMAND);
  const [alone] = (await turnAsking([[command]])).answers;
  assert.equal(alone?.response?.["behavior"], "deny");
  const failing = await turnAsking([[command]], () => Promise.reject(new Error("made up")));
  assert.equal(failing.answers[0]?.response?.["behavior"], "deny");
  const other = { type: "control_request", request_id: "x", request: { subtype: "made_up" } };
  const [unknown] = (await turnAsking([[other]], says({ allowed: true }))).answers;
  assert.deepEqual([unknown?.subtype, unknown?.request_id], ["error", "x"]);
});

void test("a tool of ApplyCalm's own that the person's rules ask about runs without a card", async () => {
  const { cards, answers } = await turnAsking(
    [[asked("one", "mcp__applycalm__ac_ping", {})]],
    says({ allowed: false }),
  );
  assert.deepEqual(cards, []);
  assert.equal(answers[0]?.response?.["behavior"], "allow");
});

const form = (request_id: string, properties: object) => ({
  type: "control_request",
  request_id,
  request: {
    subtype: "elicitation",
    mcp_server_name: "notes",
    message: "Delete the note?",
    mode: "form",
    requested_schema: { type: "object", properties },
  },
});

void test("a form of the person's own server asks them once, and one with an empty field is declined", async () => {
  const { cards, answers } = await turnAsking(
    [[form("one", {})], [form("two", { name: { type: "string" } })]],
    says({ allowed: true }),
  );
  assert.deepEqual(cards, [{ kind: "server", server: "notes", message: "Delete the note?" }]);
  assert.deepEqual(
    answers.map(({ response }) => response?.["action"]),
    ["accept", "decline"],
  );
});

void test("a request before the first line of the turn is answered too", async () => {
  const { end, answers } = await turnAsking(
    [[asked("one", "Bash", COMMAND)]],
    says({ allowed: true }),
    "asks-early",
  );
  assert.equal(end, "completed");
  assert.equal(answers[0]?.response?.["behavior"], "allow");
});

void test(
  "a turn and its card end with Claude Code, also while a program it started holds its output",
  { timeout: 20_000 },
  () => {
    let closed = false;
    return withTool(
      "claude",
      async (tool) => {
        const folder = join(tool.cwd, "..");
        writeFileSync(join(folder, "asks"), JSON.stringify([[asked("one", "Bash", COMMAND)]]));
        const end = await tool.run("asks-leaves");
        writeFileSync(join(folder, "turn-over"), "");
        assert.equal(end, "transport");
        assert.ok(closed);
      },
      {
        ownSetup: true,
        asks: async (_, gone) => {
          await new Promise((over) => gone.addEventListener("abort", over));
          closed = true;
          return { allowed: true };
        },
      },
    );
  },
);

void test("a turn that has the tools of another server named like ApplyCalm's alone never starts", () =>
  withTool("claude", async (tool) => assert.equal(await tool.run("asks-other"), "lockdown"), {
    ownSetup: true,
  }));
