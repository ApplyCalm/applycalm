import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runAccount } from "../../src/main/codex-accounts.ts";
import { providerStore } from "../../src/main/codex-provider.ts";
import type { Settings } from "../../src/shared/settings.ts";

const fileIn = () =>
  join(mkdtempSync(join(tmpdir(), "applycalm-provider-")), "codex-provider.json");

void test("no provider is confirmed until the person confirms one", async () => {
  assert.equal(await providerStore(fileIn()).read(), undefined);
});

void test("the provider the person confirmed is read back as they confirmed it, as 0600", async () => {
  const file = fileIn();
  const provider = { name: "corp", address: "https://llm.example.com/v1" };
  const previous = process.umask(0o022);
  try {
    await providerStore(file).write(provider);
  } finally {
    process.umask(previous);
  }
  assert.deepEqual(await providerStore(file).read(), provider);
  assert.equal(statSync(file).mode & 0o777, 0o600);
});

void test("a file that holds something else is an error, not a confirmed provider", async () => {
  const file = fileIn();
  writeFileSync(file, '{"address": 42}');
  await assert.rejects(providerStore(file).read());
});

void test("each Codex account keeps the provider confirmed for it, and runs read the one they use", async () => {
  const data = mkdtempSync(join(tmpdir(), "applycalm-run-providers-"));
  const id = "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
  mkdirSync(join(data, "codex-accounts", id), { recursive: true });
  let settings: Settings = {
    language: "en",
    appearance: "system",
    codexAccounts: [{ id, name: "Work" }],
  };
  const store = () => providerStore(runAccount(data, settings).providerFile);
  await store().write({ name: "Made-up Router", address: "https://router.example.test/v1" });
  settings = { ...settings, codexAccount: id };
  assert.equal(await store().read(), undefined);
  await store().write({ name: "OpenAI", address: null });
  assert.deepEqual(await store().read(), { name: "OpenAI", address: null });
  settings = { ...settings, codexAccounts: [] };
  assert.deepEqual(await store().read(), {
    name: "Made-up Router",
    address: "https://router.example.test/v1",
  });
});
