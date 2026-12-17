import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexNotFound } from "@applycalm/harness-bridge/codex/probe";
import { Effect, Fiber, Result } from "effect";
import { CodexHomeChanged, homeHolds, makeAccount } from "../../src/main/codex-accounts.ts";
import {
  type CodexChoice,
  chosenSetup,
  codexEnv,
  desktopCodexEnv,
  fakeReplyLog,
  fakeTaskLog,
  fakeTurns,
  fileAppears,
  importHarness,
  type PickedCodex,
} from "../../src/main/import-harness.ts";
import type { Settings } from "../../src/shared/settings.ts";

const CALLS = [{ name: "ac_profile_import_propose", arguments: { cvs: [], entries: [] } }];

/** A turn whose tool server no Codex here reaches, as each made-up Codex stops first. */
const TURN = {
  cwd: tmpdir(),
  prompt: "",
  compactPrompt: "",
  task: "Read this job.",
  server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
};

function fileWith(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), "applycalm-fake-")), "fake.json");
  writeFileSync(file, text);
  return file;
}

void test("a person's build runs their Codex, whatever the variable says", async () => {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify(CALLS)) };
  assert.equal(await fakeTurns(env, false), undefined);
});

void test("a test build without the variable runs Codex", async () => {
  assert.equal(await fakeTurns({}, true), undefined);
  assert.equal(await fakeTurns({ APPLYCALM_FAKE_HARNESS: "" }, true), undefined);
});

void test("a file of calls is the one turn every run makes", async () => {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify(CALLS)) };
  assert.deepEqual(await fakeTurns(env, true), [{ calls: CALLS }]);
});

function scriptedTurns(turns: readonly unknown[]) {
  return fakeTurns({ APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify({ turns })) }, true);
}

void test("scripted turns can ask for a provider, call a tool and wait for Stop", async () => {
  const ask = { calls: [], unconfirmedProvider: "https://llm.example.com/v1" };
  const turns = [ask, { calls: CALLS }, { calls: [], waits: true }];
  assert.deepEqual(await scriptedTurns(turns), turns);
});

void test("a turn may end with Codex's word for a turn it stopped, after its calls", async () => {
  const turns = [{ calls: CALLS, ended: "interrupted" }];
  assert.deepEqual(await scriptedTurns(turns), turns);
});

void test("a turn may say words after its calls, as the agent answers the person", async () => {
  const turns = [{ calls: CALLS, says: "Your CV has one job." }];
  assert.deepEqual(await scriptedTurns(turns), turns);
});

void test("a file that holds something else is an error, not a harness", async () => {
  const noName = { APPLYCALM_FAKE_HARNESS: fileWith('[{"arguments": {}}]') };
  await assert.rejects(fakeTurns(noName, true));
  const noTurn = { APPLYCALM_FAKE_HARNESS: fileWith('{"turns": []}') };
  await assert.rejects(fakeTurns(noTurn, true));
});

const PI = { OPENAI_API_KEY: "sample", ANTHROPIC_API_KEY: "second", MISTRAL_API_KEY: "third" };
void test("Codex keeps the launch environment apart from the keys reserved for Pi", () => {
  const kept = { PATH: "/usr/bin", HOME: "/home/rana", CODEX_HOME: "/home/rana/account" };
  const env = { ...kept, ...PI, UNSET: undefined };
  assert.deepEqual(codexEnv(env), kept);
  assert.deepEqual(desktopCodexEnv({ ...env, OpenAI_Api_Key: "mixed case" }, "win32"), kept);
  assert.equal(env.OPENAI_API_KEY, "sample");
});

void test("desktopCodexEnv adds the usual user CLI folders without duplicates", () => {
  const env = desktopCodexEnv({ PATH: "/usr/bin:/opt/homebrew/bin", HOME: "/home/rana" }, "darwin");
  const dirs = (env["PATH"] ?? "").split(":");
  assert.equal(dirs[0], "/usr/bin");
  assert.equal(dirs[1], "/opt/homebrew/bin");
  assert.ok(dirs.includes("/home/rana/.local/bin"));
  assert.ok(dirs.includes("/usr/local/bin"));
  assert.ok(!dirs.some((dir) => dir.includes("node_modules")));
  assert.equal(new Set(dirs).size, dirs.length);
});

void test("a person's build writes no task down, whatever the variable says", () => {
  const file = join(mkdtempSync(join(tmpdir(), "applycalm-tasks-")), "tasks.jsonl");
  assert.equal(fakeTaskLog({ APPLYCALM_FAKE_TASKS: file }, false), undefined);
  assert.equal(fakeTaskLog({}, true), undefined);
  assert.equal(fakeTaskLog({ APPLYCALM_FAKE_TASKS: "" }, true), undefined);
});

void test("a test build writes each fake turn's task as one line of the file the variable names", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "applycalm-tasks-")), "tasks.jsonl");
  const write = fakeTaskLog({ APPLYCALM_FAKE_TASKS: file }, true);
  assert.notEqual(write, undefined);
  await write?.('Read this job.\n{"link":"https://jobs.example.com/a"}');
  await write?.("Propose the CV for this job.");
  assert.deepEqual(
    readFileSync(file, "utf8")
      .trimEnd()
      .split("\n")
      .map((line): unknown => JSON.parse(line)),
    ['Read this job.\n{"link":"https://jobs.example.com/a"}', "Propose the CV for this job."],
  );
});

void test("a person's build writes no reply down, whatever the variable says", () => {
  const file = join(mkdtempSync(join(tmpdir(), "applycalm-replies-")), "replies.jsonl");
  assert.equal(fakeReplyLog({ APPLYCALM_FAKE_REPLIES: file }, false), undefined);
  assert.equal(fakeReplyLog({}, true), undefined);
  assert.equal(fakeReplyLog({ APPLYCALM_FAKE_REPLIES: "" }, true), undefined);
});

void test("a test build writes each fake call's reply as one line of the file the variable names", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "applycalm-replies-")), "replies.jsonl");
  const write = fakeReplyLog({ APPLYCALM_FAKE_REPLIES: file }, true);
  assert.notEqual(write, undefined);
  const found = { tool: "ac_qa_lookup", reply: { result: { structuredContent: { answers: [] } } } };
  const refused = { tool: "ac_nothing", reply: { error: { code: -32602, message: "No tool" } } };
  await write?.(found);
  await write?.(refused);
  assert.deepEqual(
    readFileSync(file, "utf8")
      .trimEnd()
      .split("\n")
      .map((line): unknown => JSON.parse(line)),
    [found, refused],
  );
});

void test("a turn may end on the test's cue, a file the test makes once it is ready", async () => {
  const cue = join(mkdtempSync(join(tmpdir(), "applycalm-cue-")), "fit-ends");
  const turns = [{ calls: CALLS, endsWhen: cue }];
  assert.deepEqual(await scriptedTurns(turns), turns);
  let appeared = false;
  const waiting = (async () => {
    await fileAppears(cue, new AbortController().signal);
    appeared = true;
  })();
  await Promise.resolve();
  assert.equal(appeared, false);
  writeFileSync(cue, "");
  await waiting;
  assert.equal(appeared, true);
});

void test("a cue already made ends the wait at once", async () => {
  const cue = join(mkdtempSync(join(tmpdir(), "applycalm-cue-")), "made");
  writeFileSync(cue, "");
  await fileAppears(cue, new AbortController().signal);
});

void test("a stopped turn's wait for its cue fails, so nothing waits on after it", async () => {
  const cue = join(mkdtempSync(join(tmpdir(), "applycalm-cue-")), "never-made");
  const stop = new AbortController();
  const waiting = fileAppears(cue, stop.signal);
  stop.abort();
  await assert.rejects(waiting, { name: "AbortError" });
});

void test("a run with no Codex found fails as missing, and starts no codex from the PATH", async () => {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-no-codex-"));
  const started = join(bin, "started");
  writeFileSync(join(bin, "codex"), `#!/bin/sh\n/usr/bin/touch ${JSON.stringify(started)}\n`);
  chmodSync(join(bin, "codex"), 0o755);
  const harness = importHarness(
    undefined,
    { PATH: bin },
    { codex: () => ({ program: null }) },
  )(undefined);
  const ended = await Effect.runPromise(Effect.result(harness.runTurn(TURN)));
  assert.ok(Result.isFailure(ended) && ended.failure instanceof CodexNotFound, String(ended));
  assert.equal(existsSync(started), false);
});

/** Runs one turn of the Codex `codex` returns, a made-up one that notes its CODEX_HOME and stops. */
async function codexHomeOfRun(
  shellHome: string | undefined,
  home: string | undefined,
  picked?: { readonly home: string | undefined },
): Promise<string> {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-codex-home-"));
  const noted = join(bin, "noted");
  const program = join(bin, "codex");
  // The app server reads ApplyCalm's first line before it stops, as Codex does. Under Bun, a run
  // of a program gone before that first write never ended, which CI's Linux met on every run.
  const firstLine = `if [ "$1" = "app-server" ]; then read -r _; fi`;
  writeFileSync(
    program,
    `#!/bin/sh\ntest -z "$OPENAI_API_KEY$ANTHROPIC_API_KEY$MISTRAL_API_KEY" || CODEX_HOME=unexpected-key\nprintf '%s' "$CODEX_HOME" > ${JSON.stringify(noted)}\n${firstLine}\n`,
  );
  chmodSync(program, 0o755);
  const env = desktopCodexEnv({ ...PI, PATH: "/usr/bin:/bin", CODEX_HOME: shellHome });
  const harness = importHarness(undefined, env, {
    codex: () => ({ program, ...(home === undefined ? {} : { home }) }),
  })(undefined, false, picked);
  const ended = await Effect.runPromise(Effect.result(harness.runTurn(TURN)));
  assert.ok(Result.isFailure(ended), String(ended));
  return readFileSync(noted, "utf8");
}

void test("a run of a Codex account starts Codex in that account's home, whatever the shell set", async () => {
  assert.equal(
    await codexHomeOfRun("/made-up/shell-home", "/made-up/account-home"),
    "/made-up/account-home",
  );
});

void test("a run of the person's own Codex keeps the home their shell set", async () => {
  assert.equal(await codexHomeOfRun("/made-up/shell-home", undefined), "/made-up/shell-home");
  assert.equal(await codexHomeOfRun(undefined, undefined), "");
});

void test("an application's pick of an account, or of the person's own Codex, wins over Settings' account", async () => {
  const settings = "/made-up/settings-account";
  assert.equal(
    await codexHomeOfRun("/made-up/shell-home", settings, { home: "/made-up/picked" }),
    "/made-up/picked",
  );
  assert.equal(
    await codexHomeOfRun("/made-up/shell-home", settings, { home: undefined }),
    "/made-up/shell-home",
  );
});

void test("a run asks Codex for the model, effort and speed saved in Settings, and none left empty", () => {
  assert.deepEqual(
    chosenSetup({
      program: "codex",
      model: " gpt-6.2-sol ",
      effort: "max",
      serviceTier: "priority",
    }),
    {
      model: "gpt-6.2-sol",
      effort: "max",
      serviceTier: "priority",
    },
  );
  assert.deepEqual(chosenSetup({ program: "codex", model: "", effort: " " }), {});
  assert.deepEqual(chosenSetup({ program: "codex" }), {});
});

void test("a turn of the file may be a search: the addresses each search lists, then its answer", async () => {
  const posting = "https://orchard-lane.example/careers/support-engineer";
  const turns = [{ calls: [], finds: [[posting]], says: posting }];
  const read = await scriptedTurns(turns);
  assert.deepEqual(read, turns);
  const heard: unknown[] = [];
  const hear = (value: unknown) => {
    heard.push(value);
    return Promise.resolve();
  };
  const search = importHarness(
    read,
    {},
  )(undefined).runSearch({
    cwd: "/stand-in/run",
    prompt: "APPLYCALM_PROMPT",
    compactPrompt: "APPLYCALM_COMPACT_PROMPT",
    task: "APPLYCALM_TASK",
    said: hear,
    found: hear,
  });
  assert.equal(await Effect.runPromise(search), "completed");
  assert.deepEqual(heard, [[posting], posting]);
});

void test("a search with no Codex found fails as missing, as any turn does", async () => {
  const search = importHarness(
    undefined,
    {},
    { codex: () => ({ program: null }) },
  )(undefined).runSearch({
    cwd: "/stand-in/run",
    prompt: "APPLYCALM_PROMPT",
    compactPrompt: "APPLYCALM_COMPACT_PROMPT",
    task: "APPLYCALM_TASK",
    found: () => Promise.resolve(),
  });
  const result = await Effect.runPromise(Effect.result(search));
  assert.ok(Result.isFailure(result) && result.failure instanceof CodexNotFound);
});

/**
 * A fake search turn of `turns` that was at work and is being stopped: whether the stop has
 * landed, and the stop itself. `quitting` is the app's quit.
 */
async function stoppedAtWork(turns: readonly unknown[], quitting?: AbortSignal) {
  const env = { APPLYCALM_FAKE_HARNESS: fileWith(JSON.stringify({ turns })) };
  const read = await fakeTurns(env, true);
  assert.deepEqual(read, turns);
  const { promise: atWork, resolve: told } = Promise.withResolvers<void>();
  const harness = importHarness(
    read,
    {},
    {
      told: () => {
        told();
        return Promise.resolve();
      },
      ...(quitting === undefined ? {} : { quitting }),
    },
  )(undefined);
  const fiber = Effect.runFork(
    harness.runSearch({
      cwd: "/stand-in/run",
      prompt: "APPLYCALM_PROMPT",
      compactPrompt: "APPLYCALM_COMPACT_PROMPT",
      task: "APPLYCALM_TASK",
      found: () => Promise.resolve(),
    }),
  );
  await atWork;
  const stop = Effect.runPromise(Fiber.interrupt(fiber));
  // A stop nothing holds lands before the next task of the loop, so the test sees it here.
  await new Promise(setImmediate);
  return { landed: () => fiber.pollUnsafe() !== undefined, stop };
}

void test("a turn that nothing holds is stopped at once", async () => {
  const { landed, stop } = await stoppedAtWork([{ calls: [], waits: true }]);
  assert.equal(landed(), true);
  await stop;
});

void test("a stopped turn may hold its end until the test's cue, a file the test makes", async () => {
  const cue = join(mkdtempSync(join(tmpdir(), "applycalm-cue-")), "stop-lands");
  const { landed, stop } = await stoppedAtWork([{ calls: [], waits: true, stopsWhen: cue }]);
  assert.equal(landed(), false);
  writeFileSync(cue, "");
  await stop;
  assert.equal(landed(), true);
});

void test("a held stop lands as the app quits, so a test that never gives its cue leaves no app", async () => {
  const cue = join(mkdtempSync(join(tmpdir(), "applycalm-cue-")), "stop-lands");
  const quit = new AbortController();
  const turns = [{ calls: [], waits: true, stopsWhen: cue }];
  const { landed, stop } = await stoppedAtWork(turns, quit.signal);
  try {
    assert.equal(landed(), false);
    quit.abort();
    // A harness that no longer hears the quit ends the test at its time limit, with no cue.
    await stop;
    assert.equal(landed(), true);
    assert.equal(existsSync(cue), false);
  } finally {
    // The hold of a failed test ends here, so its look for the cue does not run on.
    writeFileSync(cue, "");
    await stop;
  }
});

/** A home the person named, just added as Settings keeps it, beside a data folder of its own. */
async function namedHomeAdded() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-home-check-")));
  const data = join(root, "data");
  mkdirSync(data);
  mkdirSync(join(root, "home"), { mode: 0o700 });
  const made = await makeAccount(data, { name: "Side", home: join(root, "home") });
  if (made.kind !== "made" || made.account.home === undefined) throw new Error("No home added");
  const settings: Settings = { language: "en", appearance: "system" };
  const holds = (at: string) => homeHolds(data, { ...settings, codexAccounts: [made.account] }, at);
  return { home: made.account.home, holds };
}

void test("a run in a named home that is no longer the private folder added starts no Codex", async () => {
  const { home, holds } = await namedHomeAdded();
  const bin = mkdtempSync(join(tmpdir(), "applycalm-home-check-bin-"));
  const started = join(bin, "started");
  const program = join(bin, "codex");
  const firstLine = `if [ "$1" = "app-server" ]; then read -r _; fi`;
  writeFileSync(program, `#!/bin/sh\n/usr/bin/touch ${JSON.stringify(started)}\n${firstLine}\n`);
  chmodSync(program, 0o755);
  const harnessIn = (choice: CodexChoice, picked?: PickedCodex) => {
    const made = importHarness(undefined, { PATH: bin }, { codex: () => choice, homeHolds: holds });
    return made(undefined, false, picked);
  };
  const settingsHome = harnessIn({ program, home });
  const pickedHome = harnessIn({ program }, { home });
  chmodSync(home, 0o777);
  for (const harness of [settingsHome, pickedHome]) {
    const search = { ...TURN, found: () => Promise.resolve() };
    for (const run of [harness.runTurn(TURN), harness.runSearch(search)]) {
      const ended = await Effect.runPromise(Effect.result(run));
      assert.ok(Result.isFailure(ended) && ended.failure instanceof CodexHomeChanged);
    }
  }
  assert.equal(existsSync(started), false);
  assert.deepEqual(readdirSync(home), []);
  // The same home, private again, holds, and Codex starts in it.
  chmodSync(home, 0o700);
  await Effect.runPromise(Effect.result(settingsHome.runTurn(TURN)));
  assert.equal(existsSync(started), true);
});

void test("a scripted turn in a changed named home fails as Codex's does, and the next harness runs it", async () => {
  const { home, holds } = await namedHomeAdded();
  const told: string[] = [];
  const harnessOf = importHarness(
    [
      { calls: [], ended: "first" },
      { calls: [], ended: "second" },
    ],
    {},
    {
      told: (task) => Promise.resolve(void told.push(task)),
      codex: () => ({ program: null, home }),
      homeHolds: holds,
    },
  );
  chmodSync(home, 0o777);
  const ended = await Effect.runPromise(Effect.result(harnessOf(undefined).runTurn(TURN)));
  assert.ok(Result.isFailure(ended) && ended.failure instanceof CodexHomeChanged, String(ended));
  assert.deepEqual(told, []);
  chmodSync(home, 0o700);
  const search = { ...TURN, found: () => Promise.resolve() };
  assert.equal(await Effect.runPromise(harnessOf(undefined).runSearch(search)), "first");
});
