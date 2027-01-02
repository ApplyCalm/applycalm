import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Fiber, Result } from "effect";
import { CodexHomeChanged, homeHolds } from "../../src/main/codex-accounts.ts";
import { codexHome, codexSessions, homePath, UnusableHome } from "../../src/main/codex-sessions.ts";
import { desktopCodexEnv, importHarness } from "../../src/main/import-harness.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { longFolder } from "../long-folder.ts";

void test("Windows uses the profile or an explicit Codex home regardless of casing", () => {
  const shell = { HOME: "D:\\shell", UserProfile: "C:\\Sample" };
  const base = desktopCodexEnv(shell, "win32");
  assert.equal(base["USERPROFILE"], "C:\\Sample");
  assert.equal(homePath(base, "win32", "C:\\Sample"), "C:\\Sample\\.codex");
  assert.equal(homePath(base, "win32", "D:\\Profile"), "D:\\Profile\\.codex");
  const env = desktopCodexEnv({ ...shell, Codex_Home: "D:\\account" }, "win32");
  assert.equal(homePath(env, "win32"), "D:\\account");
  assert.equal(env["Codex_Home"], undefined);
});

void test("Windows cannot collapse an invalid path into another account before checking it", () => {
  for (const path of [
    "C:\\Accounts\\missing\\..",
    "C:\\Accounts\\file/../work",
    "\\Accounts\\work",
    "\\\\?\\C:\\Accounts\\missing\\..",
    "\\\\?\\C:\\Accounts\\file/../work",
    "\\\\?\\",
  ])
    assert.throws(() => homePath({ CODEX_HOME: path }, "win32"), UnusableHome);
});

void test("Windows keeps an extended-length Codex home for the folder checks to resolve", () => {
  for (const path of ["\\\\?\\C:\\Accounts\\work", "\\\\?\\UNC\\server\\share\\work"])
    assert.equal(homePath({ CODEX_HOME: path }, "win32"), path);
});

void test("a file or broken link cannot be used as the Codex home", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "invalid-home-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "file");
  const link = join(root, "link");
  writeFileSync(file, "");
  symlinkSync(join(root, "missing"), link, "dir");
  for (const path of [file, link, link + "/", file + "/..", join(root, "missing") + "/.."])
    await assert.rejects(codexHome({ CODEX_HOME: path }), UnusableHome);
});

void test("a Codex folder whose check file fails for any reason of the system's is unusable", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "codex-long-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  await assert.rejects(codexHome({ CODEX_HOME: longFolder(root) }), UnusableHome);
});

void test("a run in a named home now linked elsewhere saves no check file where the link leads", async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "codex-moved-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [data, home, moved] = [join(root, "data"), join(root, "home"), join(root, "moved")];
  mkdirSync(data);
  mkdirSync(moved, { mode: 0o700 });
  symlinkSync(moved, home, "dir");
  // Saving a file in a folder and removing it changes the folder's time.
  const past = new Date("2026-01-01T00:00:00Z");
  utimesSync(moved, past, past);
  const settings: Settings = {
    language: "en",
    appearance: "light",
    codexAccounts: [{ id: "codex-11111111-1111-4111-8111-111111111111", name: "Side", home }],
  };
  const make = importHarness(
    [{ calls: [] }],
    {},
    {
      sessions: codexSessions(),
      codex: () => ({ home, program: null }),
      homeHolds: (path) => homeHolds(data, settings, path),
    },
  );
  const result = await Effect.runPromise(Effect.result(make(undefined).runSearch(search)));
  assert.ok(Result.isFailure(result) && result.failure instanceof CodexHomeChanged, String(result));
  assert.equal(statSync(moved).mtimeMs, past.getTime());
});

void test("the session key survives first launch under a linked parent", async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "codex-home-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const link = join(root, "link");
  symlinkSync(root, link, "dir");
  // Windows answers the real profile, which no test may touch, so there the folder is named and made.
  const named = process.platform === "win32";
  if (named) mkdirSync(join(root, ".codex"));
  const env = named ? { CODEX_HOME: join(link, ".codex") } : { HOME: link };
  const before = await codexHome(env);
  if (!named) mkdirSync(join(link, ".codex"));
  assert.equal(before, join(root, ".codex"));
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

void test("an account with an empty home stops as changed and leaves the default login free", async (t) => {
  const data = realpathSync(mkdtempSync(join(tmpdir(), "codex-empty-")));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const own = join(data, ".codex");
  mkdirSync(own, { mode: 0o700 });
  const sessions = codexSessions();
  const settings: Settings = {
    language: "en",
    appearance: "light",
    codexAccounts: [{ id: "codex-11111111-1111-4111-8111-111111111111", name: "Work", home: "" }],
  };
  const signOuts: string[] = [];
  const make = importHarness(
    [{ calls: [] }],
    { HOME: data },
    {
      sessions,
      codex: () => ({ home: "", program: null }),
      homeHolds: async (path) => {
        signOuts.push(await sessions.signOut(own, async () => "signed out"));
        return homeHolds(data, settings, path);
      },
    },
  );
  const result = await Effect.runPromise(Effect.result(make(undefined).runSearch(search)));
  assert.ok(Result.isFailure(result) && result.failure instanceof CodexHomeChanged, String(result));
  assert.ok(!signOuts.includes("busy"), String(signOuts));
  assert.equal(await sessions.signOut(own, async () => "signed out"), "signed out");
});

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

void test("an account being removed refuses new tasks inside it but allows a sibling", async () => {
  const sessions = codexSessions();
  const folder = join(process.cwd(), "work");
  const home = join(folder, "home");
  const use = (path: string) =>
    Effect.runPromise(Effect.result(sessions.during(path, Effect.succeed(path))));
  const result = await sessions.remove(folder, async () => {
    const denied = await use(home);
    assert.ok(Result.isFailure(denied) && denied.failure instanceof CodexHomeChanged);
    assert.equal(
      await sessions.using(home, async () => assert.fail("The folder is leaving")),
      undefined,
    );
    assert.ok(Result.isSuccess(await use(folder + "-other")));
    return "removed";
  });
  assert.equal(result, "removed");
  assert.ok(Result.isSuccess(await use(home)));
  assert.equal(await sessions.using(home, async () => "checked"), "checked");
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
