import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { Effect, Fiber, Redacted } from "effect";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { codexSessions } from "../../src/main/codex-sessions.ts";
import { API_KEY_MOST, CodexKeySignInSchema } from "../../src/shared/settings-info.ts";
import {
  bundledCatalog,
  checkedSignIn,
  chooseActiveModel,
  homeChangedOverview,
  probeCodexOverview,
  runCodexSignIn,
  runnableModels,
} from "../../src/main/codex-settings.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-codex-settings-"));
after(() => rmSync(root, { recursive: true, force: true }));

const here = dirname(fileURLToPath(import.meta.url));
const stub = join(here, "../../../../packages/harness-bridge/tests/fixtures/codex/record-args.ts");

void test("chooseActiveModel prefers Settings override, then Codex config, then default model", () => {
  const models = [
    { id: "gpt-6.2-sol", displayName: "GPT-6.2-Sol", isDefault: true },
    { id: "gpt-6.2-astra", displayName: "GPT-6.2-Astra", isDefault: false },
  ];
  assert.equal(chooseActiveModel("gpt-6.2-astra", "gpt-6.2-sol", models), "gpt-6.2-astra");
  assert.equal(chooseActiveModel(null, "gpt-6.2-astra", models), "gpt-6.2-astra");
  assert.equal(chooseActiveModel(null, null, models), "gpt-6.2-sol");
  assert.equal(chooseActiveModel(null, null, []), null);
});

// The made-up Codex starts Bun twice, which can take seconds while the other checks run beside it,
// and the probe itself may wait up to its own 15 seconds.
const PROBE_TEST = { timeout: 20_000 };

void test(
  "probeCodexOverview reports missing when no Codex was found and error when app-server exits early",
  PROBE_TEST,
  async () => {
    const runsDir = join(root, "runs");
    mkdirSync(runsDir, { recursive: true });

    const missing = await probeCodexOverview({
      binaryPath: null,
      configuredPath: null,
      selectedModel: null,
      env: { PATH: "" },
      runsDir,
    });
    assert.equal(missing.state, "missing");
    assert.equal(missing.binaryPath, null);
    assert.equal(missing.signedIn, false);

    const errored = await probeCodexOverview({
      binaryPath: stub,
      configuredPath: stub,
      selectedModel: null,
      env: {
        PATH: process.env["PATH"] ?? "",
        APPLYCALM_FAKE_VERSION: "codex-cli 2.1.0",
      },
      runsDir,
    });
    assert.equal(errored.state, "error");
    assert.equal(errored.binaryPath, stub);
    assert.equal(errored.version, "2.1.0");
  },
);

/** A made-up Codex that writes `stderr` and fails, with no app server behind it. */
function plantFailingCodex(name: string, stderr: string): string {
  const path = join(root, name, "codex");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\necho ${JSON.stringify(stderr)} >&2\nexit 1\n`);
  chmodSync(path, 0o755);
  return path;
}

void test("an account whose named home changed shows so, with no sign-in and no models", () => {
  const changed = homeChangedOverview({
    binaryPath: "/made-up/bin/codex",
    configuredPath: null,
    selectedModel: "gpt-6.2-sol",
  });
  assert.equal(changed.state, "homeChanged");
  assert.equal(changed.binaryPath, "/made-up/bin/codex");
  assert.equal(changed.signedIn, false);
  assert.equal(changed.accountKind, null);
  assert.deepEqual(changed.models, []);
});

const CHANGED = homeChangedOverview({
  binaryPath: null,
  configuredPath: null,
  selectedModel: null,
});

void test("a rejected key stays out of the IPC error and its console output", async () => {
  const marker = "made-up-refused-key";
  const handle = checkedHandler(CodexKeySignInSchema, () => "accepted");
  for (const apiKey of ["  ", marker + "x".repeat(API_KEY_MOST)]) {
    await assert.rejects(
      handle(true, { account: null, defaultId: "sample", apiKey }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message.includes(marker), false);
        assert.equal(inspect(error).includes(marker), false);
        return true;
      },
    );
  }
});

void test("a sign-in in a named home that changed starts no Codex and ends showing the change", async () => {
  let started = 0;
  const result = await checkedSignIn({
    sessions: codexSessions(),
    method: "chatgpt",
    env: () => Promise.resolve(undefined),
    changed: () => CHANGED,
    signIn: () => {
      started += 1;
      return Promise.resolve("signedIn");
    },
    overview: () => Promise.resolve(CHANGED),
  });
  assert.deepEqual(result, { kind: "homeChanged", overview: CHANGED });
  assert.equal(started, 0);
});

void test("Cancel during the first folder check clears an outdated default account", async () => {
  const controller = new AbortController();
  const result = await checkedSignIn({
    sessions: codexSessions(),
    method: "apiKey",
    signal: controller.signal,
    env: () => {
      controller.abort();
      return Promise.resolve(undefined);
    },
    changed: () => CHANGED,
    recheck: () => assert.fail("Cancel must stop the second lookup"),
    signIn: () => assert.fail("The folder changed"),
    overview: () => assert.fail("No key was sent"),
  });
  assert.deepEqual(result, { kind: "checkCancelled", overview: CHANGED });
});

void test("a sign-in whose named home changed while it ran ends showing the change, not signed in", async () => {
  const shell = { PATH: "/usr/bin", CODEX_HOME: "/made-up" };
  const used: unknown[] = [];
  const result = await checkedSignIn({
    sessions: codexSessions(),
    method: "chatgpt",
    env: () => Promise.resolve(shell),
    changed: () => CHANGED,
    signIn: (env) => {
      used.push(env);
      return Promise.resolve("signedIn");
    },
    overview: () => Promise.resolve(CHANGED),
  });
  assert.deepEqual(result, { kind: "homeChanged", overview: CHANGED });
  assert.deepEqual(used, [shell]);
  const cancelled = await checkedSignIn({
    sessions: codexSessions(),
    method: "chatgpt",
    env: () => Promise.resolve(shell),
    changed: () => CHANGED,
    signIn: () => Promise.resolve("cancelled"),
    overview: () => Promise.resolve(CHANGED),
  });
  assert.deepEqual(cancelled, { kind: "cancelled" });
});

void test("sign-in succeeds only when the account in that home uses the chosen method", async () => {
  const check = (overview: typeof CHANGED, method: "apiKey" | "chatgpt" = "apiKey") =>
    checkedSignIn({
      sessions: codexSessions(),
      method,
      env: () => Promise.resolve({ CODEX_HOME: "/made-up" }),
      changed: () => CHANGED,
      signIn: () => Promise.resolve("signedIn"),
      overview: () => Promise.resolve(overview),
    });
  const ready: typeof CHANGED = {
    ...CHANGED,
    state: "ready",
    signedIn: true,
    accountKind: "apiKey",
  };
  assert.deepEqual(await check({ ...CHANGED, state: "signedOut" }), { kind: "failed" });
  assert.deepEqual(await check({ ...CHANGED, state: "error" }), { kind: "failed" });
  assert.deepEqual(await check({ ...ready, accountKind: "chatgpt" }), { kind: "failed" });
  assert.deepEqual(await check({ ...ready, accountKind: null }), { kind: "failed" });
  const changed = { kind: "homeChanged", overview: CHANGED };
  assert.deepEqual(await check(CHANGED, "chatgpt"), changed);
  assert.deepEqual(await check(CHANGED), { ...changed, keyMayBill: true });
  assert.deepEqual(await check(ready), { kind: "signedIn", overview: ready });
  const chat = { ...ready, accountKind: "chatgpt" };
  assert.deepEqual(await check(chat, "chatgpt"), { kind: "signedIn", overview: chat });
  assert.deepEqual(await check(ready, "chatgpt"), { kind: "failed" });
  assert.deepEqual(await check({ ...CHANGED, state: "signedOut" }, "chatgpt"), { kind: "failed" });
  assert.deepEqual(await check({ ...CHANGED, state: "error" }, "chatgpt"), { kind: "failed" });
});

void test("probeCodexOverview says files are missing when Codex says its platform package is", async () => {
  const runsDir = join(root, "runs");
  mkdirSync(runsDir, { recursive: true });
  const probe = (binaryPath: string | null) =>
    probeCodexOverview({
      binaryPath,
      configuredPath: null,
      selectedModel: null,
      env: { PATH: "/usr/bin:/bin" },
      runsDir,
    });
  // The words Codex's npm package (codex-cli/bin/codex.js) throws when its platform package is gone,
  // and a stack line that names a home folder, which must stay in the main process.
  const home = "/Users/made-up-person/.npm-global";
  const broken = await probe(
    plantFailingCodex(
      "codex-broken",
      `Error: Missing optional dependency @openai/codex-darwin-arm64. Reinstall Codex: npm install -g @openai/codex@latest\n    at ${home}/lib/node_modules/@openai/codex/bin/codex.js:94:11`,
    ),
  );
  assert.equal(broken.state, "error");
  assert.equal(broken.missingFiles, true);
  assert.equal(JSON.stringify(broken).includes("made-up-person"), false);
  const failing = await probe(plantFailingCodex("codex-failing", "Error: no config"));
  assert.equal(failing.state, "error");
  assert.equal(failing.missingFiles, false);
  assert.equal((await probe(null)).missingFiles, false);
});

void test("runCodexSignIn starts no Codex when Cancel comes while it prepares its folder", async () => {
  const runsDir = join(root, "sign-in-runs");
  const started = join(root, "codex-started");
  // A made-up Codex that only leaves a mark that it ran.
  const codex = join(root, "made-up-codex");
  writeFileSync(codex, '#!/bin/sh\ntouch "$STARTED"\n');
  chmodSync(codex, 0o755);
  const controller = new AbortController();
  const outcome = runCodexSignIn({
    binaryPath: codex,
    env: { PATH: process.env["PATH"] ?? "", STARTED: started, CODEX_HOME: "/made-up" },
    runsDir,
    login: { kind: "chatgpt", openBrowser: () => Promise.resolve() },
    signal: controller.signal,
  });
  controller.abort();
  assert.equal(await outcome, "cancelled");
  assert.equal(existsSync(started), false);
  assert.deepEqual(readdirSync(runsDir), []);
});

// A made-up Codex that signs in, then marks the SIGTERM ApplyCalm sends to stop it and keeps
// running, so the stop waits on it.
const SIGNS_IN = [
  "#!/usr/bin/env bun",
  'import { writeFileSync } from "node:fs";',
  'import { createInterface } from "node:readline";',
  "const send = (message: object) => process.stdout.write(`${JSON.stringify(message)}\\n`);",
  'process.on("SIGTERM", () => writeFileSync(process.env["STOPPING"] ?? "", ""));',
  "setInterval(() => undefined, 1000);",
  "for await (const line of createInterface({ input: process.stdin })) {",
  "  const { id, method } = JSON.parse(line);",
  '  if (method === "initialize") {',
  '    send({ id, result: { userAgent: "codex/0.174.0", codexHome: "/made-up", platformFamily: "unix", platformOs: "macos" } });',
  '  } else if (method === "account/login/start") {',
  '    send({ id, result: { type: "chatgpt", loginId: "login-1", authUrl: "https://auth.example.test/" } });',
  '    send({ method: "account/login/completed", params: { loginId: "login-1", success: true, error: null } });',
  "  }",
  "}",
  "",
].join("\n");

void test(
  "runCodexSignIn reports a sign-in that completed as signed in when Cancel comes as Codex stops",
  { timeout: 10_000 },
  async () => {
    const folder = join(root, "late-cancel");
    mkdirSync(folder);
    const stopping = join(folder, "stopping");
    const codex = join(folder, "made-up-codex");
    writeFileSync(codex, SIGNS_IN);
    chmodSync(codex, 0o755);
    const controller = new AbortController();
    const outcome = runCodexSignIn({
      binaryPath: codex,
      env: { PATH: process.env["PATH"] ?? "", STOPPING: stopping, CODEX_HOME: "/made-up" },
      runsDir: join(folder, "runs"),
      login: { kind: "chatgpt", openBrowser: () => Promise.resolve() },
      signal: controller.signal,
    });
    // ApplyCalm stops Codex only once the sign-in has answered, so the account is saved by now.
    await until(() => existsSync(stopping));
    controller.abort();
    assert.equal(await outcome, "signedIn");
  },
);

/** The stand-in accepts the test key only over standard input and records only the account type. */
async function signInWithKey(folder: string, apiKey: string) {
  let requests = 0;
  mkdirSync(folder);
  const runsDir = join(folder, "runs");
  const outcome = await runCodexSignIn({
    binaryPath: join(here, "..", "key-codex.ts"),
    env: { PATH: process.env["PATH"] ?? "", CODEX_HOME: realpathSync(folder) },
    runsDir,
    login: {
      kind: "apiKey",
      apiKey: Redacted.make(apiKey),
      onRequest: () => {
        requests += 1;
      },
    },
    signal: new AbortController().signal,
  });
  assert.equal(requests, 1);
  return { outcome, runsDir };
}

void test(
  "the key goes only to Codex on standard input and leaves the runs folder empty",
  PROBE_TEST,
  async () => {
    const folder = join(root, "key");
    const { outcome, runsDir } = await signInWithKey(folder, "made-up-key-0001");
    assert.equal(outcome, "signedIn");
    assert.equal(readFileSync(join(folder, "test-login"), "utf8"), "apiKey");
    assert.deepEqual(readdirSync(runsDir), []);
  },
);

void test("a key Codex refuses fails the sign-in", PROBE_TEST, async () => {
  const { outcome } = await signInWithKey(join(root, "refused-key"), "made-up-key-0002");
  assert.equal(outcome, "failed");
});

/** Resolves once `done` answers true, checking again each time the event loop is free. */
async function until(done: () => boolean): Promise<void> {
  while (!done()) await setImmediate();
}

function isGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return true;
    throw error;
  }
}

// A Codex whose catalog command hangs must not outlive the overview that timed out on it.
void test(
  "an interrupted catalog read stops Codex's catalog command",
  { timeout: 10_000 },
  async () => {
    const folder = join(root, "catalog-hangs");
    mkdirSync(folder);
    const pidFile = join(folder, "pid");
    const codex = join(folder, "made-up-codex");
    // It marks a SIGTERM before it ends, so a command that ended by itself cannot pass. It waits
    // in short sleeps: macOS's sh, bash 3.2, can hold a trap until a long `wait` ends.
    writeFileSync(
      codex,
      [
        "#!/bin/sh",
        "trap 'touch \"$PID_FILE.stopped\"; exit 143' TERM",
        'echo $$ > "$PID_FILE.part" && mv "$PID_FILE.part" "$PID_FILE"',
        "i=0",
        'while [ "$i" -lt 300 ]; do /bin/sleep 0.1; i=$((i + 1)); done',
        "",
      ].join("\n"),
    );
    chmodSync(codex, 0o755);
    const env = { PATH: process.env["PATH"] ?? "", PID_FILE: pidFile };
    const reading = Effect.runFork(bundledCatalog(codex, folder, env));
    // A read that ends by itself, such as a made-up Codex that cannot start, fails here at once.
    await until(() => existsSync(pidFile) || reading.pollUnsafe() !== undefined);
    assert.equal(reading.pollUnsafe(), undefined);
    const pid = Number(readFileSync(pidFile, "utf8").trim());
    assert.ok(Number.isInteger(pid) && pid > 0, String(pid));
    await Effect.runPromise(Fiber.interrupt(reading));
    await until(() => isGone(pid));
    assert.equal(existsSync(`${pidFile}.stopped`), true);
  },
);

void test("runnableModels offers only the models in the catalog a locked run starts from", () => {
  const listed = [
    { id: "gpt-6.2-sol", displayName: "GPT-6.2-Sol", isDefault: true },
    { id: "gpt-6.3-nova", displayName: "GPT-6.3-Nova", isDefault: false },
  ];
  const bundled = { models: [{ slug: "gpt-6.2-sol", shell_type: "local" }, { slug: "gpt-5" }] };
  assert.deepEqual(
    runnableModels(listed, bundled).map((model) => model.id),
    ["gpt-6.2-sol"],
  );
});

void test("runnableModels gives each model the efforts and speeds its catalog entry offers", () => {
  const listed = [{ id: "gpt-6.2-sol", displayName: "GPT-6.2-Sol", isDefault: true }];
  const entry = {
    slug: "gpt-6.2-sol",
    default_reasoning_level: "low",
    supported_reasoning_levels: [{ effort: "low" }, { effort: "max" }, { effort: "ultra" }],
    service_tiers: [{ id: "priority", name: "Fast", description: "2x speed, increased usage" }],
  };
  assert.deepEqual(runnableModels(listed, { models: [entry] }), [
    {
      id: "gpt-6.2-sol",
      displayName: "GPT-6.2-Sol",
      isDefault: true,
      efforts: ["low", "max"],
      defaultEffort: "low",
      speeds: [{ id: "priority", name: "Fast" }],
      defaultSpeed: "default",
    },
  ]);
});
