import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import {
  codexInstalled,
  CodexNotFound,
  CodexSignedOut,
  parseCodexVersion,
  probeCodex,
} from "../../src/codex/probe.ts";
import { onSession } from "./replay.ts";

// The sessions were recorded from Codex in stand-in homes, with the network shut.
const HOME = "/stand-in/home";
const here = dirname(fileURLToPath(import.meta.url));
const stub = join(here, "..", "fixtures", "codex", "record-args.ts");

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

void test("parseCodexVersion reads any Codex CLI version string", () => {
  assert.equal(parseCodexVersion("codex-cli 0.174.0\n"), "0.174.0");
  assert.equal(parseCodexVersion("codex-cli 2.1.0"), "2.1.0");
  assert.equal(parseCodexVersion("1.5.0-rc1\n"), "1.5.0-rc1");
  assert.equal(parseCodexVersion("codex-cli\n"), "");
  assert.equal(parseCodexVersion("   \n"), "");
});

void test("codexInstalled accepts any installed version and fails only when missing", async () => {
  const env = { PATH: process.env["PATH"] ?? "", APPLYCALM_FAKE_VERSION: "codex-cli 2.0.0" };
  const version = await Effect.runPromise(codexInstalled(stub, env));
  assert.equal(version, "2.0.0");

  const missing = await Effect.runPromise(
    Effect.flip(codexInstalled(join(here, "no-such-codex-binary"), env)),
  );
  assert.ok(missing instanceof CodexNotFound, String(missing));
});
