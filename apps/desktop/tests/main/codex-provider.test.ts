import assert from "node:assert/strict";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { providerStore } from "../../src/main/codex-provider.ts";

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
