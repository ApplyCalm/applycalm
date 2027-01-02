import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import { Effect, Result } from "effect";
import { KEY_CODEX } from "../key-codex-program.ts";
import { checkAccount } from "../../src/main/codex-settings.ts";
import { codexSessions } from "../../src/main/codex-sessions.ts";
import { importHarness } from "../../src/main/import-harness.ts";
import { lockedOut, SignInLocked, signInLocked } from "../../src/main/sign-in-file.ts";
import { longFolder } from "../long-folder.ts";

const PAST = new Date("2026-01-01T00:00:00Z");
const keyCodex = KEY_CODEX;
const root = mkdtempSync(join(tmpdir(), "sign-in-file-runs-"));
after(() => rmSync(root, { recursive: true, force: true }));
const PROBE_TEST = { timeout: 20_000 };

/** A turn whose tool server no Codex here reaches, as the scripted Codex stops first. */
const TURN = {
  cwd: tmpdir(),
  prompt: "",
  compactPrompt: "",
  task: "Read this job.",
  server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
};

function codexFolder() {
  return mkdtempSync(join(tmpdir(), "sign-in-file-"));
}

void test("a Codex folder with no sign-in file has none locked", async () => {
  const home = codexFolder();
  try {
    assert.equal(await signInLocked(home), false);
  } finally {
    rmSync(home, { recursive: true });
  }
});

void test("a sign-in file the person can read and change is not locked, and the check leaves it", async () => {
  const home = codexFolder();
  const file = join(home, "auth.json");
  writeFileSync(file, "{}", { mode: 0o600 });
  utimesSync(file, PAST, PAST);
  try {
    assert.equal(await signInLocked(home), false);
    assert.equal(readFileSync(file, "utf8"), "{}");
    assert.equal(statSync(file).mtime.getTime(), PAST.getTime());
  } finally {
    rmSync(home, { recursive: true });
  }
});

// Mode 000 stands in for a file root owns after `sudo codex login`: the person can't open either.
void test("a sign-in file the person can't open or can't change is locked", async () => {
  for (const mode of [0o000, 0o400]) {
    const home = codexFolder();
    const file = join(home, "auth.json");
    writeFileSync(file, "{}");
    chmodSync(file, mode);
    try {
      assert.equal(await signInLocked(home), true, mode.toString(8));
    } finally {
      chmodSync(file, 0o600);
      rmSync(home, { recursive: true });
    }
  }
});

// A full table of open files, say, would come and go, and the file may well be the person's own.
void test("a failure that says nothing of who may open the file rises", async () => {
  // The real path, as macOS counts `/var` as `/private/var` against the limit.
  const parent = realpathSync(codexFolder());
  const home = join(longFolder(parent), "g".repeat(12));
  mkdirSync(home);
  try {
    await assert.rejects(signInLocked(home), { code: "ENAMETOOLONG" });
    // A run keeps Codex's sign-out, which its end can name, in place of the check's failure.
    const signedOut = new CodexSignedOut({ inFile: true });
    assert.equal(await lockedOut(signedOut, home), signedOut);
  } finally {
    rmSync(parent, { recursive: true });
  }
});

void test("a folder in the sign-in file's place is locked, as Codex can't read it either", async () => {
  const home = codexFolder();
  mkdirSync(join(home, "auth.json"));
  try {
    assert.equal(await signInLocked(home), true);
  } finally {
    rmSync(home, { recursive: true });
  }
});

/**
 * How a run of the scripted Codex ends in a home with a sign-in file of `mode`, and `store` as
 * the sign-in store Codex's config names. The scripted Codex says signed out at any file, as Codex
 * does at one it can't open. Mode 000 stands in for the file `sudo codex login` leaves to root.
 */
async function signedOutRun(mode: number, store?: string) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "locked-run-")));
  const file = join(home, "auth.json");
  writeFileSync(file, "{}");
  chmodSync(file, mode);
  if (store !== undefined) writeFileSync(join(home, "auth-store"), store);
  try {
    const env = { PATH: process.env["PATH"] ?? "", CODEX_HOME: home };
    const harness = importHarness(undefined, env, {
      sessions: codexSessions(),
      codex: () => ({ program: keyCodex }),
    })(undefined);
    const ended = await Effect.runPromise(Effect.result(harness.runTurn(TURN)));
    assert.ok(Result.isFailure(ended), String(ended));
    return ended.failure;
  } finally {
    chmodSync(file, 0o600);
    rmSync(home, { recursive: true, force: true });
  }
}

void test(
  "a run whose Codex keeps its sign-in in a file it can't open ends naming the file",
  PROBE_TEST,
  async () => {
    assert.ok((await signedOutRun(0o000)) instanceof SignInLocked);
    assert.ok((await signedOutRun(0o000, "file")) instanceof SignInLocked);
    // "auto" reads auth.json when the keyring holds no sign-in, as a signed-out one doesn't.
    assert.ok((await signedOutRun(0o000, "auto")) instanceof SignInLocked);
  },
);

void test(
  "a run stays signed out at a sign-in file it can open, or one a keyring keeps",
  PROBE_TEST,
  async () => {
    const open = await signedOutRun(0o600);
    assert.ok(open instanceof CodexSignedOut && open.inFile, String(open));
    for (const store of ["keyring", "ephemeral"]) {
      const ended = await signedOutRun(0o000, store);
      assert.ok(ended instanceof CodexSignedOut && !ended.inFile, store);
    }
  },
);

/**
 * Settings' view of the scripted Codex in a home whose sign-in file the person can't open, with
 * `store` as the sign-in store Codex's config names. Mode 000 stands in for a file root owns.
 */
async function lockedView(name: string, store?: string) {
  const home = join(root, name);
  mkdirSync(home, { mode: 0o700 });
  const file = join(home, "auth.json");
  writeFileSync(file, "{}");
  chmodSync(file, 0o000);
  if (store !== undefined) writeFileSync(join(home, "auth-store"), store);
  try {
    return await checkAccount(codexSessions(), realpathSync(home), null, {
      binaryPath: keyCodex,
      configuredPath: null,
      selectedModel: null,
      env: { PATH: process.env["PATH"] ?? "", CODEX_HOME: realpathSync(home) },
      runsDir: join(root, `${name}-runs`),
    });
  } finally {
    chmodSync(file, 0o600);
  }
}

void test("Settings names a sign-in file Codex keeps but can't open", PROBE_TEST, async () => {
  assert.equal((await lockedView("locked-unset"))?.signInFileLocked, true);
  assert.equal((await lockedView("locked-file", "file"))?.signInFileLocked, true);
  assert.equal((await lockedView("locked-auto", "auto"))?.signInFileLocked, true);
});

void test(
  "Settings names no sign-in file when Codex keeps its sign-in elsewhere",
  PROBE_TEST,
  async () => {
    for (const store of ["keyring", "ephemeral"]) {
      const view = await lockedView(`locked-${store}`, store);
      assert.equal(view?.state, "signedOut", store);
      assert.equal(view?.signInFileLocked, undefined, store);
    }
  },
);
