import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { CodexSignedOut, inspectCodex, probeCodex } from "../../src/codex/probe.ts";
import { onSession, signedOutAnswer, signedOutSession } from "./replay.ts";

const HOME = "/stand-in/home";

// From Codex's auth storage: "auto" reads the keyring, then auth.json when the keyring holds none.
void test("a signed-out Codex says whether it keeps its sign-in in its folder's file", async () => {
  const stores = [
    [undefined, true],
    [null, true],
    ["file", true],
    ["keyring", false],
    ["auto", true],
    ["ephemeral", false],
  ] as const;
  for (const [store, inFile] of stores) {
    const failure = await onSession(signedOutSession(HOME, store), (client) =>
      Effect.flip(probeCodex(client, HOME)),
    );
    assert.ok(failure instanceof CodexSignedOut && failure.inFile === inFile, String(store));
    const inspected = await onSession(signedOutSession(HOME, store), (client) =>
      inspectCodex(client, HOME),
    );
    assert.equal(inspected.signInInFile, inFile, String(store));
  }
});

// Codex's sign-out stands when it won't say where it keeps the sign-in, and names no file then.
void test("a signed-out Codex that refuses or garbles config/read stays signed out", async () => {
  const answers = [
    { error: { code: -32600, message: "config/read is unknown" } },
    { result: { config: "unreadable" } },
  ];
  for (const answer of answers) {
    const failure = await onSession(signedOutAnswer(HOME, answer), (client) =>
      Effect.flip(probeCodex(client, HOME)),
    );
    assert.ok(failure instanceof CodexSignedOut && !failure.inFile, JSON.stringify(failure));
    const inspected = await onSession(signedOutAnswer(HOME, answer), (client) =>
      inspectCodex(client, HOME),
    );
    assert.equal(inspected.signedIn, false);
    assert.equal(inspected.signInInFile, false);
  }
});
