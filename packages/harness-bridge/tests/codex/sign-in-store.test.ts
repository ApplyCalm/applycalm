import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { CodexSignedOut, inspectCodex, probeCodex } from "../../src/codex/probe.ts";
import { onSession, signedOutSession } from "./replay.ts";

const HOME = "/stand-in/home";

// From Codex's `AuthCredentialsStoreMode`: "auto" keeps it in the keyring when there is one.
void test("a signed-out Codex says whether it keeps its sign-in in its folder's file", async () => {
  const stores = [
    [undefined, true],
    [null, true],
    ["file", true],
    ["keyring", false],
    ["auto", false],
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
