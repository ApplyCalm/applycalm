import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { checkVersion, CodexNotPinned, CodexSignedOut, probeCodex } from "../../src/codex/probe.ts";
import { onSession } from "./replay.ts";

// The sessions were recorded from Codex 0.173.0 in stand-in homes, with the network shut.
const HOME = "/stand-in/home";

void test("a Codex with no sign-in is refused before any model is chosen", async () => {
  const failure = await onSession("probe-signed-out", (client) =>
    Effect.flip(probeCodex(client, HOME)),
  );
  assert.ok(failure instanceof CodexSignedOut, String(failure));
});

void test("the model the person's config names is the one a run uses", async () => {
  const model = await onSession("probe-config-model", (client) => probeCodex(client, HOME));
  assert.equal(model, "gpt-6.2-astra");
});

void test("with no model in the config, a run uses the one Codex marks its default", async () => {
  const model = await onSession("probe-default-model", (client) => probeCodex(client, HOME));
  assert.equal(model, "gpt-6.2-sol");
});

void test("only the version whose lockdown was probed passes", async () => {
  await Effect.runPromise(checkVersion("codex-cli 0.173.0\n"));
  const refused = await Effect.runPromise(Effect.flip(checkVersion("codex-cli 0.174.0")));
  assert.ok(refused instanceof CodexNotPinned);
  assert.equal(refused.found, "codex-cli 0.174.0");
});
