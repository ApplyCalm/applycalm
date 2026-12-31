// OpenCode with the person's own setup (ARCHITECTURE §3.3, "User override"): it starts beside their
// settings and without the lockdown, asks them before it acts, and goes on after a no.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Effect, Fiber, Result, Schema } from "effect";
import type { AskPerson, HarnessAsk } from "../../src/asks.ts";
import { openCodeHarness } from "../../src/opencode/harness.ts";
import { plantOpenCode } from "./installation.ts";

const MODEL = "openai/sample";
const SERVER = { url: "http://127.0.0.1:1234/{env:HOME}", toolTimeoutSec: 60 };
const options = (["allow_always", "allow_once", "reject_once"] as const).map((kind) => ({
  kind,
  name: kind,
  optionId: { allow_always: "always", allow_once: "once", reject_once: "reject" }[kind],
}));
const request = (toolCallId: string, name: string, rawInput: object) => ({
  sessionId: "sample",
  toolCall: { toolCallId, name, title: name, rawInput },
  options,
});
/** A command, with the folder OpenCode adds to one that names none. */
const shell = (toolCallId: string, command: string) => (cwd: string) =>
  request(toolCallId, "shell", { command, cwd });

const readStart = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);
const readPrompt = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ prompt: Schema.Array(Schema.Unknown) })),
);

interface Turned {
  readonly ownSetup: boolean;
  /** What OpenCode asks in a turn of the folder `cwd`. */
  readonly asks: readonly ((cwd: string) => object)[];
  readonly person?: AskPerson;
  /** The variables the person typed for OpenCode, beside the sample. */
  readonly typed?: Readonly<Record<string, string>>;
}

/** A scripted OpenCode that asks `asks`, a turn for it, and what it left. */
function planted(t: TestContext, { ownSetup, asks, person, typed: more = {} }: Turned) {
  const root = mkdtempSync(join(tmpdir(), "applycalm-oc-own-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [cwd, home] = [join(root, "run"), join(root, "home")];
  mkdirSync(cwd);
  writeFileSync(join(root, "connected"), "");
  writeFileSync(join(root, "asks"), JSON.stringify(asks.map((ask) => ask(cwd))));
  const typed = { args: [], variables: { SAMPLE_TYPED: "yes", ...more } };
  const env = { USER: "sample", XDG_CONFIG_HOME: join(home, "settings"), SECRET_KEY: "no" };
  const setup = { program: plantOpenCode(root), home, path: root, env, typed, ownSetup };
  const harness = openCodeHarness(setup, { source: "direct", model: MODEL });
  const cards: HarnessAsk[] = [];
  const turn = {
    cwd,
    prompt: "ApplyCalm's prompt",
    compactPrompt: "Keep appLanguage.",
    task: "Fill the form",
    server: { ...SERVER, authorization: "Bearer synthetic" },
    ...(person && {
      asks: ((ask, gone, stands) => {
        cards.push(ask);
        return person(ask, gone, stands);
      }) satisfies AskPerson,
    }),
  };
  const kept = (name: string) => readFileSync(join(root, name), "utf8").trim().split("\n");
  return { run: harness.runTurn(turn), cards, cwd, home, kept };
}

/** One turn to its end, and what OpenCode started with, asked and was told. */
async function turned(t: TestContext, asked: Turned) {
  const { run, kept, ...seen } = planted(t, asked);
  const result = await Effect.runPromise(Effect.result(run));
  return {
    ...seen,
    ended: Result.isSuccess(result) ? result.success : result.failure.step,
    started: readStart(kept("started").join("\n")),
    prompts: kept("prompts").map((line) => readPrompt(line).prompt),
    answers: kept("answers"),
  };
}

const text = (words: string) => [{ type: "text", text: words }];

void test("OpenCode starts beside the person's settings, with ApplyCalm's own over them", async (t) => {
  const { started, cwd, home, ended } = await turned(t, {
    ownSetup: true,
    asks: [shell("one", "ls")],
    person: () => Promise.resolve({ allowed: true }),
  });
  assert.equal(ended, "completed");
  const { OPENCODE_CONFIG_CONTENT: content = "", ...env } = started;
  assert.deepEqual(
    [env["HOME"], env["XDG_CONFIG_HOME"], env["USER"], env["SAMPLE_TYPED"]],
    [home, join(home, "settings"), "sample", "yes"],
  );
  assert.equal(env["APPLYCALM_MCP_AUTH"], "Bearer synthetic");
  for (const name of ["OPENCODE_CONFIG_DIR", "OPENCODE_DISABLE_CLAUDE_CODE", "SECRET_KEY"])
    assert.equal(name in env, false, name);
  // OpenCode puts values in place of {env:…} before it reads the settings, so only ours may stay.
  assert.deepEqual(content.match(/\{(?:env|file):[^}]*\}/gu), ["{env:APPLYCALM_MCP_AUTH}"]);
  const prompt = join(cwd, "prompt.md");
  assert.deepEqual(JSON.parse(content), {
    update: "disable",
    share: "disabled",
    automations: false,
    experimental: { home_memory: false, machines: false },
    agents: { title: { disabled: true } },
    instructions: [prompt],
    permissions: [{ action: "applycalm_ac_*", resource: "*", effect: "allow" }],
    mcp: {
      servers: {
        applycalm: {
          type: "remote",
          url: SERVER.url,
          protocol: "legacy",
          codemode: false,
          oauth: false,
          headers: { Authorization: "{env:APPLYCALM_MCP_AUTH}" },
          timeout: { execution: 60_000 },
        },
      },
    },
  });
  assert.match(readFileSync(prompt, "utf8"), /^ApplyCalm's prompt\n[^]*Keep appLanguage\.$/u);
});

void test("a no ends OpenCode's turn, so it hears why and goes on in the same session", async (t) => {
  const { cards, answers, prompts, ended } = await turned(t, {
    ownSetup: true,
    asks: [shell("one", "ls"), shell("two", "rm -r letters"), shell("three", "pwd")],
    person: (ask) =>
      Promise.resolve({ allowed: ask.kind === "command" && ask.command !== "rm -r letters" }),
  });
  assert.deepEqual(
    cards.map((card) => (card.kind === "command" ? card.command : card.kind)),
    ["ls", "rm -r letters", "pwd"],
  );
  assert.deepEqual(answers, ["once", "reject", "once"]);
  assert.deepEqual(prompts, [
    text("ApplyCalm task:\nFill the form"),
    text("The person did not allow this. Go on without it."),
  ]);
  assert.equal(ended, "completed");
});

void test("a card names the home OpenCode starts in, which the person can type", async (t) => {
  const typedHome = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-oc-home-")));
  t.after(() => rmSync(typedHome, { recursive: true, force: true }));
  const change = { change: "add", path: join(typedHome, "letter.txt"), diff: "+Hello" };
  for (const typed of [
    { HOME: typedHome, USERPROFILE: typedHome },
    // OpenCode's own variable, which it reads before the others.
    { OPENCODE_TEST_HOME: typedHome },
  ]) {
    const { cards } = await turned(t, {
      ownSetup: true,
      typed,
      asks: [() => request("one", "write", { path: "~/letter.txt", content: "Hello\n" })],
      person: () => Promise.resolve({ allowed: false }),
    });
    assert.deepEqual(cards, [{ kind: "files", changes: [change] }]);
  }
});

void test("with flags the person typed, a card names no folder the agent may have left", async (t) => {
  const { cards, answers, prompts } = await turned(t, {
    ownSetup: true,
    typed: { OPENCODE_FLAGS: "machines" },
    asks: [
      shell("one", "ls"),
      () => request("two", "write", { path: "letter.txt", content: "Hello\n" }),
    ],
    person: () => Promise.resolve({ allowed: true }),
  });
  assert.deepEqual(cards, [{ kind: "command", command: "ls", access: [] }]);
  assert.deepEqual(answers, ["once", "reject"]);
  assert.match(JSON.stringify(prompts[1]), /ApplyCalm can't show the person/u);
});

void test("with nobody to ask, each request with the own setup is a no", async (t) => {
  const { answers, ended } = await turned(t, { ownSetup: true, asks: [shell("one", "ls")] });
  assert.deepEqual([answers, ended], [["reject"], "completed"]);
});

void test("a stop takes back the card that waits, and OpenCode's session goes", async (t) => {
  const shown = Promise.withResolvers<AbortSignal>();
  const { run, kept } = planted(t, {
    ownSetup: true,
    asks: [shell("one", "ls")],
    person: (_ask, gone) => {
      shown.resolve(gone);
      return new Promise((done) =>
        gone.addEventListener("abort", () => done({ allowed: true }), { once: true }),
      );
    },
  });
  const fiber = Effect.runFork(run);
  const gone = await shown.promise;
  assert.equal(gone.aborted, false);
  await Effect.runPromise(Fiber.interrupt(fiber));
  assert.equal(gone.aborted, true);
  assert.deepEqual(kept("calls").slice(-2), ["$/cancel_request", "session/delete"]);
});
