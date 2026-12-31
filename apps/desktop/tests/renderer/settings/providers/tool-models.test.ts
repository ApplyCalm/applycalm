// What the list and a tool's page say of a tool's sign-in, or of an API key where it has no account.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keyOf, whileSigningIn } from "../../../../src/renderer/settings/providers/tool-models.ts";

const models = [{ id: "openai/sample" }];

void test("Pi and OpenCode are ready with a model, and not set up without one", () => {
  assert.deepEqual(keyOf(models, undefined), { said: "ready", asking: false });
  assert.deepEqual(keyOf([], models), { said: "notSetUp", asking: false });
});

void test("their last list says how they stand while they are asked again", () => {
  assert.deepEqual(keyOf("checking", models), { said: "ready", asking: true });
  assert.deepEqual(keyOf("checking", []), { said: "notSetUp", asking: true });
  assert.deepEqual(keyOf("checking", undefined), { asking: true });
});

void test("a check that failed says nothing of a key, whatever the last list held", () => {
  assert.deepEqual(keyOf("failed", models), { asking: false });
});

void test("a tool that can't answer while the person signs in is signed out, not unread", () => {
  const unread = { asking: false } as const;
  const starting = { kind: "starting" } as const;
  assert.deepEqual(whileSigningIn(unread, starting), { said: "signedOut", asking: false });
  const failed = { kind: "idle", end: "unconfirmed" } as const;
  assert.deepEqual(whileSigningIn(unread, failed), { said: "signedOut", asking: false });
  // The tool is asked once a sign-in ends, and its own answer settles it.
  assert.deepEqual(whileSigningIn({ asking: true }, failed), { asking: true });
  assert.deepEqual(whileSigningIn(unread, { kind: "idle", end: "signedIn" }), unread);
  assert.deepEqual(whileSigningIn(unread, { kind: "signingOut" }), unread);
  const ready = { said: "ready", asking: true } as const;
  assert.deepEqual(whileSigningIn(ready, starting), ready);
});
