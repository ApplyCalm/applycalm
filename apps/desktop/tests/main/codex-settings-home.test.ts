// A sign-in to Codex takes back the yes to the account's email and plan first, which can wait on
// other saves. The folder is checked after that, so the login goes only to the folder shown.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codexSessions } from "../../src/main/codex-sessions.ts";
import { checkedSignIn, homeChangedOverview } from "../../src/main/codex-settings.ts";

const CHANGED = homeChangedOverview({
  binaryPath: "/made-up/codex",
  configuredPath: null,
  selectedModel: null,
});

void test("a home that changes while the old yes is taken back starts no Codex", async () => {
  let home = "/made-up";
  const result = await checkedSignIn({
    sessions: codexSessions(),
    method: "chatgpt",
    forget: () => {
      home = "/moved";
      return Promise.resolve();
    },
    env: () => Promise.resolve(home === "/made-up" ? { CODEX_HOME: home } : undefined),
    changed: () => CHANGED,
    signIn: () => assert.fail("The folder changed"),
    overview: () => assert.fail("No sign-in ran"),
  });
  assert.deepEqual(result, { kind: "homeChanged", overview: CHANGED });
});

void test("a sign-in starts no Codex when the old yes could not be taken back", async () => {
  const result = await checkedSignIn({
    sessions: codexSessions(),
    method: "chatgpt",
    forget: () => Promise.reject(new Error("The disk is full")),
    env: () => Promise.resolve({ CODEX_HOME: "/made-up" }),
    changed: () => CHANGED,
    signIn: () => assert.fail("The old yes stands"),
    overview: () => assert.fail("No sign-in ran"),
  });
  assert.deepEqual(result, { kind: "failed" });
});
