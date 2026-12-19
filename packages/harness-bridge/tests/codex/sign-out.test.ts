import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { CodexStillSignedIn, signOutCodex } from "../../src/codex/probe.ts";
import { onSession, readSession } from "./replay.ts";

const logoutSession = (account: object | null) => [
  ...readSession("probe-signed-out").slice(0, 3),
  { from: "applycalm" as const, message: { id: 1, method: "account/read", params: {} } },
  {
    from: "codex" as const,
    message: { id: 1, result: { account: { type: "chatgpt" }, requiresOpenaiAuth: true } },
  },
  { from: "applycalm" as const, message: { id: 2, method: "account/logout" } },
  { from: "codex" as const, message: { id: 2, result: {} } },
  { from: "applycalm" as const, message: { id: 3, method: "account/read", params: {} } },
  {
    from: "codex" as const,
    message: { id: 3, result: { account, requiresOpenaiAuth: true } },
  },
];

void test("sign-out asks Codex to remove its login and confirms that the home is signed out", async () => {
  await onSession(logoutSession(null), (client) => signOutCodex(client, "/stand-in/home/.codex"));
});

void test("sign-out fails when Codex still reports an account in the home", async () => {
  const failure = await onSession(logoutSession({ type: "chatgpt" }), (client) =>
    Effect.flip(signOutCodex(client, "/stand-in/home/.codex")),
  );
  assert.ok(failure instanceof CodexStillSignedIn);
});
