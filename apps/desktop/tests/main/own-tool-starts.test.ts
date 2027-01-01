// Each start of a provider's tool with what the person set for it, on stand-ins for the tools.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Result } from "effect";
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { cliCatalog, cliSetup } from "../../src/main/cli-catalog.ts";
import { runCounts } from "../../src/main/cli-runs.ts";
import { reasonOf } from "../../src/main/cv-import-run.ts";
import { importHarness } from "../../src/main/import-harness.ts";
import { turnSetup } from "../../src/main/own-setup.ts";
import { PROVIDERS } from "../../src/main/provider-catalog.ts";
import { checkProvider } from "../../src/main/provider-check.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import { providerSignIns } from "../../src/main/provider-sign-ins.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { SecretUnreadable } from "../../src/main/tool-secrets.ts";
import { typedTurns } from "../../src/main/typed-turns.ts";
import type { ToolSetup } from "../../src/shared/tool-setup.ts";
import { tempFolder } from "../temp-folder.ts";
import { toolsOf } from "./tools-of.ts";

const root = tempFolder("own-tool-starts");

const PLAIN = { language: "en", appearance: "system" } as const;
const GONE = [{ name: "GONE", sensitive: true }];
const NOTE = [{ name: "MADE_UP_NOTE", sensitive: false, value: "from the person" }];

/** A computer whose only `provider` is where the person's path leads. It notes each start. */
function computer(name: string, provider: CliProvider) {
  const folder = join(root, name);
  const [bin, runsDir, program] = [join(folder, "own"), join(folder, "runs"), join(folder, "mine")];
  mkdirSync(bin, { recursive: true });
  mkdirSync(runsDir);
  plantCli(bin, provider, "tool");
  const seen = join(folder, "seen");
  writeFileSync(
    program,
    `#!/bin/sh\necho "$1 $MADE_UP_NOTE" >> '${seen}'\nexec '${bin}/tool' "$@"\n`,
    {
      mode: 0o700,
    },
  );
  let setup: ToolSetup = { path: program };
  const settings = () =>
    ({ language: "en", appearance: "system", tools: { [provider]: setup } }) as const;
  return {
    bin,
    services: {
      searchRoots: searchRoots({
        path: "",
        home: folder,
        providerRoot: folder,
        platform: "darwin",
      }),
      tools: toolsOf({ PATH: process.env["PATH"] ?? "" }, settings),
      runsDir,
    },
    seen: () => readFileSync(seen, "utf8").trim().split("\n"),
    type: (fields: ToolSetup) => {
      setup = { path: program, ...fields };
    },
  };
}

const signInsOn = (services: ReturnType<typeof computer>["services"]) =>
  providerSignIns({
    ...services,
    cliCatalog: cliCatalog(),
    runs: runCounts(),
    closed: signal,
    open: () => Promise.resolve(true),
    tell: () => undefined,
    signInChanged: () => Promise.resolve(),
  });

const TURN = {
  cwd: root,
  prompt: "",
  compactPrompt: "",
  task: "Read this job.",
  server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
};
const unreadable = () => {
  throw new SecretUnreadable("GONE");
};
const { signal } = new AbortController();

void test("the model list comes from the tool at the person's path, with their variables", async () => {
  const { services, seen, type } = computer("models", "grok");
  type({ variables: NOTE });
  const catalogs = cliCatalog();
  assert.deepEqual(catalogs.found(services, PLAIN), ["grok"]);
  const { state } = await catalogs.read(services, signal, { provider: "grok" });
  assert.equal(state, "models");
  assert.ok(seen().every((line) => line.endsWith("from the person")));
});

void test("a tool set up anew is asked again, and no old answer takes the new one's place", async () => {
  const { services, seen } = computer("anew", "grok");
  const catalogs = cliCatalog();
  const read = () => catalogs.read(services, signal, { provider: "grok" });
  const old = read();
  catalogs.setAnew("grok");
  const anew = await read();
  assert.notEqual(await old, anew);
  assert.equal(await read(), anew);
  assert.ok(seen().length >= 2);
  catalogs.setAnew("grok");
  assert.equal(catalogs.listed("grok/grok-two"), true, "a pick of its models holds meanwhile");
  assert.notEqual(await read(), anew);
});

void test("a list a run refused is asked for again, and its models can still be picked", async () => {
  const { services } = computer("list-refused", "grok");
  const catalogs = cliCatalog();
  const read = () => catalogs.read(services, signal, { provider: "grok" });
  const old = await read();
  assert.equal(await read(), old);
  catalogs.forget("grok");
  assert.equal(catalogs.listed("grok/grok-two"), true);
  assert.notEqual(await read(), old);
});

void test("a list whose saved value can't be read has failed, and starts nothing", async () => {
  const { services, seen, type } = computer("list-gone", "grok");
  type({ variables: GONE });
  const { state } = await cliCatalog().read(services, signal, { provider: "grok" });
  assert.equal(state, "failed");
  assert.throws(seen);
});

void test("the version check runs the person's path with their variables", async () => {
  const { services, seen, type } = computer("version", "grok");
  const { tools, searchRoots: roots } = services;
  const check = () =>
    checkProvider(PROVIDERS.grok, roots, tools.placed("grok"), {
      path: tools.path("grok"),
      variables: () => tools.typed("grok").variables,
    });
  type({ variables: NOTE });
  const found = await check();
  assert.deepEqual([found.state, found.foundIn], ["found", "configured"]);
  assert.deepEqual(seen(), ["--version from the person"]);
  type({ variables: GONE });
  assert.equal((await check()).state, "error");
  assert.equal(seen().length, 1);
  type({ path: join(root, "nowhere") });
  assert.equal((await check()).state, "missing");
});

void test("a sign-out reaches the tool with the person's variables", async () => {
  const { services, seen, type } = computer("sign-out", "grok");
  type({ variables: NOTE });
  assert.equal(await signInsOn(services).signOut("grok"), "signedOut");
  assert.equal(seen()[0], "logout from the person");
});

// Pressing Sign in or Sign out right after typing leaves the field, which saves it, at that moment.
void test("a sign-in and a sign-out wait for a field still being saved", async () => {
  const actions = {
    login: (signIns: ReturnType<typeof signInsOn>) => signIns.run({ provider: "grok" }),
    logout: (signIns: ReturnType<typeof signInsOn>) => signIns.signOut("grok"),
  };
  for (const [name, start] of Object.entries(actions)) {
    const { services, bin, seen, type } = computer(`saving-${name}`, "grok");
    writeFileSync(join(bin, "let-in"), "");
    const { promise: held, resolve: save } = Promise.withResolvers<void>();
    const saved = services.tools.saving.inTurn(async () => {
      await held;
      type({ variables: NOTE });
    });
    const answer = start(signInsOn(services));
    await new Promise((done) => setImmediate(done));
    save();
    await Promise.all([saved, answer]);
    assert.equal(seen()[0], `${name} from the person`);
  }
});

void test("a turn whose saved value can't be read ends as a stopped one, for every provider", async () => {
  const { services, type } = computer("turn-gone", "grok");
  type({ variables: GONE });
  const harnessFor = importHarness(
    undefined,
    {},
    {
      cli: (id) => cliSetup(id, services),
      pi: unreadable,
      openCode: unreadable,
      codex: unreadable,
    },
  );
  const openCode = { source: "direct", model: "openai/sample" } as const;
  for (const picked of [
    { cliModel: "grok/grok-one" },
    { piModel: "openai/sample" },
    { openCode },
    undefined,
  ]) {
    const ended = await Effect.runPromise(
      Effect.result(harnessFor(undefined, false, picked).runTurn(TURN)),
    );
    assert.ok(Result.isFailure(ended) && ended.failure instanceof SecretUnreadable);
    assert.equal(reasonOf(ended.failure), "stopped");
  }
});

void test("a turn's tool starts with what was set as the turn began, whatever is saved after", async () => {
  const later = { typed: NOTE, plain: undefined };
  for (const [name, saved] of Object.entries(later)) {
    const { services, seen, type } = computer(`later-${name}`, "grok");
    const { tools, searchRoots: roots } = services;
    const set = (variables: typeof NOTE | undefined) => type(variables ? { variables } : {});
    set(saved === undefined ? NOTE : undefined);
    const ownSetups = new Set<number>();
    const own = await turnSetup(
      {
        ownSetups,
        options: { toolsNow: tools.now, workspace: () => assert.fail() },
        approvals: { asking: () => assert.fail() },
      },
      { application: 1, link: "", turn: () => assert.fail() },
      {
        run: 7,
        agent: runAgent(root, { ...PLAIN, cliModel: "grok/grok-one" }, undefined),
        ended: signal,
      },
    );
    set(saved);
    const turns = typedTurns();
    const harness = turns.counting(
      importHarness(
        undefined,
        {},
        { cli: (id, now = tools.now()) => cliSetup(id, { searchRoots: roots, tools: now }) },
      ),
      tools.now,
    );
    const { tools: read } = own;
    const made = harness(undefined, false, { cliModel: "grok/grok-one" }, { tools: read });
    const turn = made.runTurn(TURN);
    const running = Effect.runPromise(Effect.result(turn));
    const counts = turns.works();
    await running;
    const theirs = saved === undefined;
    assert.deepEqual([ownSetups.has(7), counts], [theirs, theirs]);
    assert.ok(seen().every((line) => line.endsWith("from the person") === theirs));
  }
});

void test("a Claude Code turn starts without the lockdown only when it is told the setup is the person's own", async () => {
  for (const ownSetup of [false, true]) {
    const { bin, services } = computer(`own-setup-${ownSetup}`, "claude");
    const harness = importHarness(undefined, {}, { cli: (id) => cliSetup(id, services) });
    const made = harness(undefined, ownSetup, { cliModel: "claude/asks" });
    writeFileSync(join(bin, "asks"), "[]");
    const cwd = mkdtempSync(join(root, "turn-"));
    await Effect.runPromise(Effect.result(made.runTurn({ ...TURN, cwd })));
    assert.equal(
      readFileSync(join(bin, "calls"), "utf8").includes("--strict-mcp-config"),
      !ownSetup,
    );
  }
});

void test("an Antigravity or a Kiro turn starts on the person's settings only when it is told so", async () => {
  for (const provider of ["antigravity", "kiro"] as const)
    for (const ownSetup of [false, true]) {
      const { bin, services } = computer(`${provider}-${ownSetup}`, provider);
      const harness = importHarness(undefined, {}, { cli: (id) => cliSetup(id, services) });
      const made = harness(undefined, ownSetup, { cliModel: `${provider}/two` });
      const cwd = mkdtempSync(join(root, "turn-"));
      assert.equal(await Effect.runPromise(made.runTurn({ ...TURN, cwd })), "completed");
      // Only then ApplyCalm's server needs a name that none of theirs has.
      const asked = readFileSync(join(bin, "asked"), "utf8");
      assert.equal(asked.includes('"name":"applycalm","url"'), !ownSetup, provider);
    }
});

void test("a Grok Build turn asks the person only when it is told the setup is their own", async () => {
  for (const ownSetup of [false, true]) {
    const { bin, services } = computer(`grok-${ownSetup}`, "grok");
    const harness = importHarness(undefined, {}, { cli: (id) => cliSetup(id, services) });
    const made = harness(undefined, ownSetup, { cliModel: "grok/two" });
    const cwd = mkdtempSync(join(root, "turn-"));
    assert.equal(await Effect.runPromise(made.runTurn({ ...TURN, cwd })), "completed");
    // Only this start of Grok's can ask, and the locked one refuses each tool of its own.
    const calls = readFileSync(join(bin, "calls"), "utf8");
    assert.deepEqual(
      [calls.includes("--no-leader"), calls.includes("--deny")],
      [ownSetup, !ownSetup],
    );
  }
});

void test("an OpenCode turn starts on the person's settings only when it is told the setup is theirs", async () => {
  const openCode = { source: "direct", model: "openai/sample" } as const;
  for (const ownSetup of [false, true]) {
    const bin = join(root, `opencode-${ownSetup}`);
    const setup = { program: plantOpenCode(bin), home: bin, path: bin };
    const harness = importHarness(undefined, {}, { openCode: () => setup });
    for (const [file, text] of [
      ["connected", ""],
      ["asks", "[]"],
    ] as const)
      writeFileSync(join(bin, file), text);
    const cwd = mkdtempSync(join(root, "turn-"));
    const turn = harness(undefined, ownSetup, { openCode }).runTurn({ ...TURN, cwd });
    assert.equal(await Effect.runPromise(turn), "completed");
    const started = readFileSync(join(bin, "started"), "utf8");
    assert.deepEqual(
      [started.includes("OPENCODE_CONFIG_CONTENT"), started.includes("OPENCODE_CONFIG_DIR")],
      [ownSetup, !ownSetup],
    );
  }
});

void test("a Pi turn starts on the person's settings only when it is told the setup is theirs", async () => {
  for (const ownSetup of [false, true]) {
    const bin = join(root, `pi-${ownSetup}`);
    // The stand-in runs its own model, which only a typed one lets a turn take.
    const typed = { args: ["--model", "openai/sample"], variables: {} };
    const env = { HOME: bin, PI_CODING_AGENT_DIR: join(bin, "theirs") };
    const setup = { program: plantPi(bin), path: bin, env, typed };
    const keys = { OPENAI_API_KEY: "sample" };
    const harness = importHarness(undefined, {}, { pi: () => ({ setup, keys }) });
    const cwd = mkdtempSync(join(root, "turn-"));
    const made = harness(undefined, ownSetup, { piModel: "openai/sample" });
    await Effect.runPromise(Effect.result(made.runTurn({ ...TURN, cwd })));
    const work = ownSetup ? join(cwd, "work") : cwd;
    assert.match(readFileSync(join(work, "calls"), "utf8"), /^get_state\n/u);
    // Only then Pi reads the person's folder, and ApplyCalm makes none for it.
    assert.deepEqual(
      [existsSync(join(cwd, "pi")), existsSync(join(cwd, "home"))],
      [ownSetup, !ownSetup],
    );
  }
});

void test("a run whose tool has typed settings counts as one with the person's own tools", async () => {
  const agent = runAgent(root, { ...PLAIN, cliModel: "claude/sample" }, undefined);
  const asked = async (typed: boolean) => {
    const ownSetups = new Set<number>();
    const runs = {
      ownSetups,
      options: {
        toolsNow: toolsOf({}, () => ({
          ...PLAIN,
          tools: typed ? { claude: { args: "--chrome" } } : {},
        })).now,
        workspace: () => assert.fail("a Claude Code turn reads no route"),
      },
      approvals: { asking: () => assert.fail("and asks by no card") },
    };
    const { ownSetup, asks } = await turnSetup(
      runs,
      { application: 1, link: "", turn: () => assert.fail() },
      { run: 7, agent, ended: signal },
    );
    return { ownSetup, asks, noted: [...ownSetups] };
  };
  assert.deepEqual(await asked(true), { ownSetup: false, asks: undefined, noted: [7] });
  assert.deepEqual(await asked(false), { ownSetup: false, asks: undefined, noted: [] });
});
