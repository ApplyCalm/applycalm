import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Fiber, Result } from "effect";
import { CodexHomeChanged, homeHolds } from "../../src/main/codex-accounts.ts";
import { codexHome, codexSessions } from "../../src/main/codex-sessions.ts";
import { importHarness } from "../../src/main/import-harness.ts";

void test("the session key survives first launch under a linked parent", async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "codex-home-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const link = join(root, "link");
  symlinkSync(root, link, "dir");
  const env = { HOME: link };
  const before = await codexHome(env);
  mkdirSync(join(link, ".codex"));
  assert.equal(await codexHome(env), before);
});

void test("a looping account folder gives a changed-home error before a turn starts", async (t) => {
  const data = mkdtempSync(join(tmpdir(), "codex-loop-"));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const home = join(data, "loop");
  symlinkSync(home, home, "dir");
  const make = importHarness(
    [{ calls: [] }],
    {},
    {
      sessions: codexSessions(),
      codex: () => ({ home, program: null }),
      homeHolds: (path) =>
        homeHolds(
          data,
          {
            language: "en",
            appearance: "light",
            codexAccounts: [
              { id: "codex-11111111-1111-4111-8111-111111111111", name: "Work", home },
            ],
          },
          path,
        ),
    },
  );
  const result = await Effect.runPromise(Effect.result(make(undefined).runSearch(search)));
  assert.ok(Result.isFailure(result) && result.failure instanceof CodexHomeChanged);
});

const search = {
  cwd: process.cwd(),
  prompt: "",
  compactPrompt: "",
  task: "Search",
  found: async () => undefined,
};

void test("a Codex turn holds its own login until interrupted", async () => {
  const sessions = codexSessions();
  const started = Promise.withResolvers<void>();
  const make = importHarness(
    [{ calls: [], waits: true }],
    { CODEX_HOME: process.cwd() },
    {
      sessions,
      told: async () => started.resolve(),
    },
  );
  const task = Effect.runFork(make(undefined).runSearch(search));
  try {
    await started.promise;
    assert.equal(await sessions.signOut(process.cwd(), async () => "ran"), "busy");
    assert.equal(await sessions.signOut("/other", async () => "ran"), "ran");
  } finally {
    await Effect.runPromise(Fiber.interrupt(task));
  }
  assert.equal(await sessions.signOut(process.cwd(), async () => "ran"), "ran");
});

void test("a new turn waits until sign-out releases the login", async () => {
  const sessions = codexSessions();
  const done = Promise.withResolvers<string>();
  const order: string[] = [];
  const ending = sessions.signOut("home", async () => {
    await done.promise;
    order.push("signed out");
    return "done";
  });
  const task = Effect.runPromise(
    sessions.during(
      "home",
      Effect.sync(() => order.push("started")),
    ),
  );
  await new Promise<void>((resolve) => setImmediate(resolve));
  done.resolve("done");
  await Promise.all([task, ending]);
  assert.deepEqual(order, ["signed out", "started"]);
});

void test("Stop interrupts a waiting turn before sign-out finishes", async () => {
  const sessions = codexSessions();
  const done = Promise.withResolvers<void>();
  const logout = sessions.signOut("home", () => done.promise);
  let started = false;
  const turn = Effect.runFork(
    sessions.during(
      "home",
      Effect.sync(() => {
        started = true;
      }),
    ),
  );
  try {
    await new Promise<void>((resolve) => setImmediate(resolve));
    await Effect.runPromise(Fiber.interrupt(turn));
  } finally {
    done.resolve();
    await logout;
  }
  assert.equal(started, false);
});
