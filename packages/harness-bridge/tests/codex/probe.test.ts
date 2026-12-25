import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Cause, Effect, Exit, Fiber, Redacted, Result } from "effect";
import { TestClock } from "effect/testing";
import { CodexGone, makeCodexClient } from "../../src/codex/client.ts";
import { PicturesUnsupported } from "../../src/codex/traits.ts";
import {
  codexInstalled,
  CodexNotFound,
  CodexSignedOut,
  inspectCodex,
  parseCodexVersion,
  probeCodex,
  startCodexApiKeyLogin,
  startCodexChatGptLogin,
} from "../../src/codex/probe.ts";
import { isGone, until } from "./processes.ts";
import { onSession, readSession, replaySession, signedOutSession } from "./replay.ts";

// The sessions were recorded from Codex in stand-in homes, with the network shut.
const HOME = "/stand-in/home";
const CODEX_HOME = "/stand-in/home/.codex";
const SIGNED_OUT = signedOutSession(HOME, "file");
const here = dirname(fileURLToPath(import.meta.url));
const stub = join(here, "..", "fixtures", "codex", "record-args.ts");

// Own setup runs the model from the account's list, which can differ from the bundled one.
async function ownPictures(
  pick: "default" | "config" | "chosen",
  inputs: unknown,
  nextCursor: unknown = null,
) {
  const chosen = pick === "chosen";
  const session = readSession(pick === "config" ? "probe-config-model" : "probe-default-model");
  const id = chosen ? 2 : 3;
  const params = pick === "default" ? {} : { includeHidden: true };
  const data = [
    {
      model: "gpt-6.2-sol",
      isDefault: true,
      inputModalities: pick === "default" ? inputs : ["text", "image"],
    },
    {
      model: "gpt-6.2-astra",
      isDefault: false,
      inputModalities: pick === "default" ? ["text", "image"] : inputs,
    },
  ];
  return onSession(
    [
      ...session.slice(0, chosen ? 6 : 8),
      { from: "applycalm", message: { id, method: "model/list", params } },
      { from: "codex", message: { id, result: { data: [], nextCursor: "next" } } },
      {
        from: "applycalm",
        message: { id: id + 1, method: "model/list", params: { ...params, cursor: "next" } },
      },
      { from: "codex", message: { id: id + 1, result: { data, nextCursor } } },
    ],
    (client) => Effect.result(probeCodex(client, HOME, chosen ? "gpt-6.2-astra" : undefined, true)),
  );
}

void test("own setup checks pictures against the chosen, configured or default model", async () => {
  for (const pick of ["default", "config", "chosen"] as const) {
    const result = await ownPictures(pick, ["text"]);
    assert.ok(
      Result.isFailure(result) && result.failure instanceof PicturesUnsupported,
      String(result),
    );
  }
});

void test("an explicit empty input list blocks pictures in own setup", async () => {
  const result = await ownPictures("chosen", []);
  assert.ok(Result.isFailure(result) && result.failure instanceof PicturesUnsupported);
});

void test("a model that takes pictures or omits its input kinds still runs", async () => {
  for (const inputs of [["text", "image"], undefined, "unknown"]) {
    const result = await ownPictures("chosen", inputs);
    assert.ok(Result.isSuccess(result) && result.success.model === "gpt-6.2-astra");
  }
});

void test("an unreadable model page gives the turn a retryable Codex failure", async () => {
  const result = await ownPictures("chosen", ["text"], 7);
  assert.ok(Result.isFailure(result) && result.failure instanceof CodexGone, String(result));
});

void test("a model list that keeps giving new cursors stops after 100 pages", async () => {
  const session = readSession("probe-default-model").slice(0, 8);
  for (let page = 0; page < 100; page += 1) {
    const id = page + 3;
    const params = page === 0 ? {} : { cursor: String(page) };
    const result = { data: [], nextCursor: String(page + 1) };
    session.push({ from: "applycalm", message: { id, method: "model/list", params } });
    session.push({ from: "codex", message: { id, result } });
  }
  const failure = await onSession(session, (client) => Effect.flip(probeCodex(client, HOME)));
  assert.ok(failure instanceof CodexGone);
  assert.match(failure.message, /model\/list exceeded 100 pages/);
});

void test("the Agent menu offers a picture model on a later page once, without hidden models", async () => {
  const first = [{ model: "words", isDefault: true, inputModalities: ["text"] }];
  const data = [
    { model: "photos", isDefault: false, inputModalities: ["text", "image"] },
    { model: "hidden", isDefault: false, hidden: true },
  ];
  const { models } = await onSession(
    [
      ...readSession("probe-default-model").slice(0, 9),
      { from: "codex", message: { id: 3, result: { data: first, nextCursor: "two" } } },
      {
        from: "applycalm",
        message: { id: 4, method: "model/list", params: { cursor: "two" } },
      },
      { from: "codex", message: { id: 4, result: { data, nextCursor: "two" } } },
    ],
    (client) => inspectCodex(client, HOME),
  );
  assert.deepEqual(
    models.map((model) => model.id),
    ["words", "photos"],
  );
});

void test("a Codex with no sign-in is refused before any model is chosen", async () => {
  const failure = await onSession(SIGNED_OUT, (client) => Effect.flip(probeCodex(client, HOME)));
  assert.ok(failure instanceof CodexSignedOut, String(failure));
});

void test("the model the person's config names is the one a run uses", async () => {
  const { model } = await onSession("probe-config-model", (client) => probeCodex(client, HOME));
  assert.equal(model, "gpt-6.2-astra");
});

void test("with no model in the config, a run uses the one Codex marks its default", async () => {
  const uses = await onSession("probe-default-model", (client) => probeCodex(client, HOME));
  // The same check tells that an API key pays for the turn.
  assert.deepEqual(uses, { model: "gpt-6.2-sol", ownKey: true });
});

void test("probeCodex honors an explicit preferred model when signed in, and still refuses when signed out", async () => {
  const chosen = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession([
          ...INIT_EXCHANGE,
          { from: "applycalm", message: { id: 1, method: "account/read", params: {} } },
          {
            from: "codex",
            message: { id: 1, result: { account: { type: "chatgpt" }, requiresOpenaiAuth: true } },
          },
        ]);
        const client = yield* makeCodexClient(replay.transport);
        const uses = yield* probeCodex(client, HOME, "gpt-6.2-astra");
        yield* replay.finished;
        return uses;
      }),
    ),
  );
  // A subscription pays for this one, so no key is named.
  assert.deepEqual(chosen, { model: "gpt-6.2-astra" });

  const refused = await onSession(SIGNED_OUT, (client) =>
    Effect.flip(probeCodex(client, HOME, "gpt-6.2-astra")),
  );
  assert.ok(refused instanceof CodexSignedOut, String(refused));
});

void test("inspectCodex reports account status and available models from the recorded sessions", async () => {
  const signedIn = await onSession("probe-default-model", (client) => inspectCodex(client, HOME));
  assert.equal(signedIn.signedIn, true);
  assert.equal(signedIn.accountKind, "apiKey");
  assert.equal(signedIn.configuredModel, null);
  assert.ok(signedIn.models.length > 0);
  assert.deepEqual(signedIn.models[0], {
    id: "gpt-6.2-sol",
    displayName: "GPT-6.2-Sol",
    isDefault: true,
  });

  const signedOut = await onSession(SIGNED_OUT, (client) => inspectCodex(client, HOME));
  assert.equal(signedOut.signedIn, false);
  assert.equal(signedOut.accountKind, null);
});

const INIT_EXCHANGE = [
  {
    from: "applycalm" as const,
    message: {
      id: 0,
      method: "initialize",
      params: {
        clientInfo: { name: "applycalm", title: null, version: "0.0.1" },
        capabilities: { experimentalApi: true },
      },
    },
  },
  {
    from: "codex" as const,
    message: {
      id: 0,
      result: {
        userAgent: "codex/0.174.0",
        codexHome: CODEX_HOME,
        platformFamily: "unix",
        platformOs: "macos",
      },
    },
  },
  { from: "applycalm" as const, message: { method: "initialized" } },
];

void test("startCodexChatGptLogin opens https authUrl and waits for account/login/completed", async () => {
  const opened: string[] = [];
  const outcome = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession([
          ...INIT_EXCHANGE,
          {
            from: "applycalm",
            message: { id: 1, method: "account/login/start", params: { type: "chatgpt" } },
          },
          {
            from: "codex",
            message: {
              id: 1,
              result: {
                type: "chatgpt",
                loginId: "login-1",
                authUrl: "https://auth.openai.com/authorize?state=abc",
              },
            },
          },
          {
            from: "codex",
            message: {
              method: "account/login/completed",
              params: { loginId: "login-1", success: true, error: null },
            },
          },
        ]);
        const client = yield* makeCodexClient(replay.transport);
        const result = yield* startCodexChatGptLogin(client, CODEX_HOME, async (url) => {
          opened.push(url);
        });
        yield* replay.finished;
        return result;
      }),
    ),
  );
  assert.deepEqual(outcome, { ok: true });
  assert.deepEqual(opened, ["https://auth.openai.com/authorize?state=abc"]);
});

void test("startCodexChatGptLogin rejects non-https authUrl without opening the browser", async () => {
  const rejected = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession([
          ...INIT_EXCHANGE,
          {
            from: "applycalm",
            message: { id: 1, method: "account/login/start", params: { type: "chatgpt" } },
          },
          {
            from: "codex",
            message: {
              id: 1,
              result: { type: "chatgpt", loginId: "login-2", authUrl: "javascript:alert(1)" },
            },
          },
        ]);
        const client = yield* makeCodexClient(replay.transport);
        return yield* startCodexChatGptLogin(client, CODEX_HOME, async () => {
          throw new Error("should not open non-https URL");
        });
      }),
    ),
  );
  assert.equal(rejected.ok, false);
});

// Made up, and in no shape an OpenAI key has, so no secret scanner takes it for one.
const MADE_UP_KEY = "made-up-key-0001";

/** The key sign-in on a Codex that answers `account/login/start` with `reply`. */
const signInWithKey = (reply: Record<string, unknown>) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession([
          ...INIT_EXCHANGE,
          {
            from: "applycalm",
            message: {
              id: 1,
              method: "account/login/start",
              params: { type: "apiKey", apiKey: MADE_UP_KEY },
            },
          },
          { from: "codex", message: { id: 1, ...reply } },
        ]);
        const client = yield* makeCodexClient(replay.transport);
        const key = Redacted.make(MADE_UP_KEY);
        let count = 0;
        const mark = () => ++count;
        const outcome = yield* startCodexApiKeyLogin(client, CODEX_HOME, key, mark);
        assert.equal(count, 1);
        yield* replay.finished;
        return outcome;
      }),
    ),
  );

void test("startCodexApiKeyLogin gives Codex the key in account/login/start, and signs in", async () => {
  assert.deepEqual(await signInWithKey({ result: { type: "apiKey" } }), { ok: true });
});

void test("a key Codex refuses ends with none of Codex's words, which may quote the key", async () => {
  const refused = await signInWithKey({
    error: { code: -32600, message: `invalid api key ${MADE_UP_KEY}` },
  });
  assert.deepEqual(refused, { ok: false, error: "refused" });
});

void test("parseCodexVersion reads any Codex CLI version string", () => {
  assert.equal(parseCodexVersion("codex-cli 0.174.0\n"), "0.174.0");
  assert.equal(parseCodexVersion("codex-cli 2.1.0"), "2.1.0");
  assert.equal(parseCodexVersion("1.5.0-rc1\n"), "1.5.0-rc1");
  assert.equal(parseCodexVersion("codex-cli\n"), "");
  assert.equal(parseCodexVersion("   \n"), "");
});

void test("codexInstalled accepts any installed version and fails only when missing", async () => {
  const env = { PATH: process.env["PATH"] ?? "", APPLYCALM_FAKE_VERSION: "codex-cli 2.0.0" };
  const version = await Effect.runPromise(codexInstalled(stub, env));
  assert.equal(version, "2.0.0");

  const missing = await Effect.runPromise(
    Effect.flip(codexInstalled(join(here, "no-such-codex-binary"), env)),
  );
  assert.ok(missing instanceof CodexNotFound, String(missing));
});

/**
 * Checks a made-up Codex whose `--version` hangs, and once it runs, moves the clock past the time
 * limit or stops the check. The command marks a SIGTERM, and waits for nothing else until the
 * check has ended and the test releases it, so a command the check left running cannot pass. It
 * waits in short sleeps: macOS's sh can hold a trap until a long `wait` ends. Answers how the
 * check ended, once the command is gone.
 */
async function hangOnVersion(then: "time limit" | "stop") {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-version-"));
  try {
    const program = join(bin, "codex");
    writeFileSync(
      program,
      [
        "#!/bin/sh",
        'here=$(dirname "$0")',
        "trap 'touch \"$here/stopped\"; exit 143' TERM",
        'echo $$ > "$here/pid.part" && mv "$here/pid.part" "$here/pid"',
        // Removing the folder ends it too, so a test that fails cannot leave it running.
        'while [ -d "$here" ] && [ ! -f "$here/release" ]; do /bin/sleep 0.1; done',
        "echo codex-cli 0.1.0",
        "",
      ].join("\n"),
    );
    chmodSync(program, 0o755);
    const pidFile = join(bin, "pid");
    const { ended, early } = await Effect.runPromise(
      Effect.gen(function* () {
        const checking = yield* Effect.forkChild(
          codexInstalled(program, { PATH: "/usr/bin:/bin" }),
        );
        yield* Effect.promise(() =>
          until(() => existsSync(pidFile) || checking.pollUnsafe() !== undefined),
        );
        // How the check stands a moment before its limit: still running, unless the limit is short.
        yield* then === "time limit" ? TestClock.adjust("4999 millis") : Fiber.interrupt(checking);
        const before = checking.pollUnsafe();
        if (then === "time limit") yield* TestClock.adjust("1 millis");
        return { ended: yield* Fiber.await(checking), early: before };
      }).pipe(Effect.provide(TestClock.layer())),
    );
    // A SIGTERM the check sent is already waiting, so the command marks it before it reads this.
    writeFileSync(join(bin, "release"), "");
    // A command that never started wrote no pid; its exit says why.
    if (existsSync(pidFile)) {
      const pid = Number(readFileSync(pidFile, "utf8").trim());
      await until(() => isGone(pid));
    }
    return { ended, early, stopped: existsSync(join(bin, "stopped")) };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

void test("a `codex --version` that does not answer in 5 s fails as no Codex, and stops", async () => {
  const { ended, early, stopped } = await hangOnVersion("time limit");
  assert.equal(early, undefined, `the check ended before its 5 s: ${String(early)}`);
  const failure = Exit.isFailure(ended) ? Cause.squash(ended.cause) : undefined;
  assert.ok(failure instanceof CodexNotFound, String(ended));
  assert.match(failure.message, /^No answer to --version in 5000 ms$/);
  assert.equal(stopped, true);
});

void test("a run stopped while `codex --version` runs stops that command", async () => {
  const { ended, stopped } = await hangOnVersion("stop");
  assert.ok(Exit.isFailure(ended) && Cause.hasInterruptsOnly(ended.cause), String(ended));
  assert.equal(stopped, true);
});

/** The default-model recording, with the person's config naming `config` instead of nothing. */
const withConfig = (config: Record<string, unknown>) =>
  readSession("probe-default-model").map(({ from, message: sent }) => {
    let text = JSON.stringify(sent);
    for (const [key, value] of Object.entries(config))
      text = text.replace(`"${key}":null`, `"${key}":${JSON.stringify(value)}`);
    const message: unknown = JSON.parse(text);
    return { from, message };
  });

const inspectWith = (config: Record<string, unknown>) =>
  onSession(withConfig(config), (client) => inspectCodex(client, HOME));

void test("inspectCodex reads the effort and speed the person's Codex config names", async () => {
  const named = await inspectWith({ model_reasoning_effort: "high", service_tier: "fast" });
  assert.equal(named.configuredEffort, "high");
  assert.equal(named.configuredServiceTier, "fast");
  const none = await onSession("probe-default-model", (client) => inspectCodex(client, HOME));
  assert.equal(none.configuredEffort, null);
  assert.equal(none.configuredServiceTier, null);
});

void test("a config that names the speed in a shape ApplyCalm does not know still inspects", async () => {
  const odd = await inspectWith({ service_tier: { tier: "fast" } });
  assert.equal(odd.signedIn, true);
  assert.equal(odd.configuredServiceTier, null);
});
