import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import {
  CodexHomeChanged,
  deleteAccountFolder,
  runAccount,
} from "../../src/main/codex-accounts.ts";
import {
  InvalidProviderFile,
  providerForTurn,
  providerStore,
  saveForTurn,
} from "../../src/main/codex-provider.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const id = "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
const confirmed = { name: "Work", address: "https://work.example.test/v1" };

function fixture(t: TestContext) {
  const data = mkdtempSync(join(tmpdir(), "applycalm-provider-"));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  return data;
}

const fileIn = (t: TestContext) => join(fixture(t), "codex-provider.json");

void test("no provider is confirmed until the person confirms one", async (t) => {
  assert.equal(await providerStore(fileIn(t)).read(), undefined);
});

void test("the provider the person confirmed is read back as they confirmed it, as 0600", async (t) => {
  const file = fileIn(t);
  const provider = { name: "corp", address: "https://llm.example.com/v1" };
  const previous = process.umask(0o022);
  try {
    await providerStore(file).write(provider);
  } finally {
    process.umask(previous);
  }
  assert.deepEqual(await providerStore(file).read(), provider);
  assert.equal(statSync(file).mode & 0o777, keptMode(0o600));
});

void test("a ChatGPT address and the hash the person confirmed are read back with it", async (t) => {
  const file = fileIn(t);
  const backend = "https://chatgpt.made-up.example";
  const provider = { name: null, address: null, backend, hash: "made-up" };
  await providerStore(file).write(provider);
  assert.deepEqual(await providerStore(file).read(), provider);
});

// ApplyCalm kept a named provider without its address before it read addresses from Codex. The
// lockdown compares the two and asks once more, so such a file must not stop the turn.
void test("a confirmation kept without an address is read, and stops no turn", async (t) => {
  const file = fileIn(t);
  writeFileSync(file, '{"name":"corp","address":null}\n');
  assert.deepEqual(await providerForTurn(file), { name: "corp", address: null });
});

void test("a file that holds something else stops a turn as an invalid file, not a confirmed provider", async (t) => {
  const file = fileIn(t);
  for (const text of ['{"address": 42}', "{}", "not a provider"]) {
    writeFileSync(file, text);
    await assert.rejects(providerStore(file).read(), InvalidProviderFile);
    assert.ok((await providerForTurn(file)) instanceof InvalidProviderFile);
  }
});

void test("a folder in place of the confirmation stops a turn as an invalid file", async (t) => {
  const file = fileIn(t);
  mkdirSync(file);
  await assert.rejects(providerStore(file).read(), InvalidProviderFile);
  assert.ok((await providerForTurn(file)) instanceof InvalidProviderFile);
});

void test("a socket in place of the confirmation stops a turn as an invalid file", async (t) => {
  // A socket's path must stay under about 100 bytes whatever TMPDIR is, so it sits in /tmp.
  const data = mkdtempSync(join("/tmp", "applycalm-socket-"));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const file = join(data, "codex-provider.json");
  const server = createServer();
  await new Promise<void>((listening) => server.listen(file, listening));
  t.after(() => new Promise<void>((closed) => server.close(() => closed())));
  await assert.rejects(providerStore(file).read(), InvalidProviderFile);
  assert.ok((await providerForTurn(file)) instanceof InvalidProviderFile);
});

void test("a link to nothing counts as no confirmation", async (t) => {
  const file = fileIn(t);
  symlinkSync(join(dirname(file), "gone.json"), file);
  assert.equal(await providerStore(file).read(), undefined);
  assert.equal(await providerForTurn(file), undefined);
});

void test("a turn requested during a save reads the new provider from its own store", async (t) => {
  const file = fileIn(t);
  await providerStore(file).write({ name: "Previous", address: null });
  const saving = providerStore(file).write(confirmed);
  const reading = providerStore(file).read();
  const [, found] = await Promise.all([saving, reading]);
  assert.deepEqual(found, confirmed);
});

void test("Remove lets an earlier confirmation finish before deleting the whole folder", async (t) => {
  const data = fixture(t);
  const work = join(data, "codex-accounts", id);
  mkdirSync(join(work, "home"), { recursive: true });
  const store = providerStore(join(work, "provider.json"));
  const saved = store.write(confirmed);
  const removed = deleteAccountFolder(data, id);
  const results = await Promise.allSettled([saved, removed]);
  assert.deepEqual(
    results.map((result) => result.status),
    ["fulfilled", "fulfilled"],
  );
  assert.equal(existsSync(work), false);
});

void test("a failed save keeps the previous confirmation and discards only the staged file", async (t) => {
  const data = fixture(t);
  const store = providerStore(join(data, "codex-provider.json"));
  await store.write(confirmed);
  const failure = new Error("Cannot serialize the new provider");
  const next = {
    ...confirmed,
    toJSON() {
      throw failure;
    },
  };
  await assert.rejects(store.write(next), failure);
  assert.deepEqual(await store.read(), confirmed);
  assert.deepEqual(readdirSync(data), ["codex-provider.json"]);
});

void test("each Codex account keeps the provider confirmed for it, and runs read the one they use", async (t) => {
  const data = fixture(t);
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

void test("a looping or replaced data folder stops a turn before Codex starts", async (t) => {
  const data = fixture(t);
  const loop = join(data, "loop");
  symlinkSync(loop, loop, "dir");
  assert.ok(
    (await providerForTurn(join(loop, "codex-provider.json"))) instanceof InvalidProviderFile,
  );
  const file = join(data, "file");
  writeFileSync(file, "");
  assert.ok((await providerForTurn(join(file, "codex-provider.json"))) instanceof CodexHomeChanged);
});

for (const link of ["symbolic link", "hard link"] as const) {
  void test(`a confirmation through a ${link} counts as none, and a save replaces only the link`, async (t) => {
    const data = fixture(t);
    const work = join(data, "codex-accounts", id);
    const other = join(data, "other");
    mkdirSync(work, { recursive: true });
    mkdirSync(other);
    const original = join(other, "provider.json");
    writeFileSync(original, `${JSON.stringify(confirmed)}\n`);
    const file =
      link === "symbolic link" ? join(data, "codex-provider.json") : join(work, "provider.json");
    if (link === "symbolic link") symlinkSync(original, file);
    else linkSync(original, file);
    const store = providerStore(file);
    assert.equal(await store.read(), undefined);
    assert.equal(await providerForTurn(file), undefined);
    const side = { name: "Side", address: null };
    await store.write(side);
    assert.deepEqual(await store.read(), side);
    assert.ok(lstatSync(file).isFile());
    assert.equal(lstatSync(file).nlink, 1);
    const saved = readdirSync(dirname(file)).filter((name) => name.includes("provider"));
    assert.deepEqual(saved, [basename(file)]);
    assert.equal(readFileSync(original, "utf8"), `${JSON.stringify(confirmed)}\n`);
  });
}

for (const link of ["account folder link", "accounts folder link"] as const) {
  void test(`provider confirmations refuse this path change: ${link}`, async (t) => {
    const data = fixture(t);
    const accounts = join(data, "codex-accounts");
    const work = join(accounts, id);
    const other = join(data, "other");
    const target = link === "accounts folder link" ? join(other, id) : other;
    mkdirSync(target, { recursive: true });
    const original = join(target, "provider.json");
    writeFileSync(original, `${JSON.stringify(confirmed)}\n`);
    if (link === "account folder link") {
      mkdirSync(accounts);
      symlinkSync(other, work, "dir");
    } else symlinkSync(other, accounts, "dir");
    const file = join(work, "provider.json");
    const store = providerStore(file);
    const entries = readdirSync(dirname(file));
    await assert.rejects(store.read(), CodexHomeChanged);
    await assert.rejects(store.write({ name: "Side", address: null }), CodexHomeChanged);
    assert.deepEqual(readdirSync(dirname(file)), entries);
    assert.equal(readFileSync(original, "utf8"), `${JSON.stringify(confirmed)}\n`);
  });
}

void test("a save a crash interrupted is cleared without writing through a link in its place", async (t) => {
  const data = fixture(t);
  const file = join(data, "codex-provider.json");
  const outside = join(data, "outside.json");
  writeFileSync(outside, "kept\n");
  linkSync(outside, `${file}.next`);
  await providerStore(file).write(confirmed);
  assert.deepEqual(await providerStore(file).read(), confirmed);
  assert.equal(readFileSync(outside, "utf8"), "kept\n");
  assert.deepEqual(readdirSync(data).toSorted(), ["codex-provider.json", "outside.json"]);
});

void test("a folder replaced during a save stops it as changed and deletes nothing through the link", async (t) => {
  const data = fixture(t);
  const work = join(data, "codex-accounts", id);
  const moved = join(data, "moved");
  mkdirSync(work, { recursive: true });
  const store = providerStore(join(work, "provider.json"));
  await store.write(confirmed);
  const swapping = {
    name: "Side",
    address: null,
    toJSON() {
      renameSync(work, moved);
      symlinkSync(moved, work, "dir");
      return { name: "Side", address: null };
    },
  };
  await assert.rejects(store.write(swapping), CodexHomeChanged);
  const kept: unknown = JSON.parse(readFileSync(join(moved, "provider.json"), "utf8"));
  assert.deepEqual(kept, confirmed);
  assert.deepEqual(readdirSync(moved).toSorted(), ["provider.json", "provider.json.next"]);
});

void test("a data folder link still permits replacing a confirmation until Remove deletes its account", async (t) => {
  const data = fixture(t);
  const real = join(data, "real");
  const alias = join(data, "alias");
  const work = join(real, "codex-accounts", id);
  mkdirSync(work, { recursive: true });
  symlinkSync(real, alias, "dir");
  const store = providerStore(join(alias, "codex-accounts", id, "provider.json"));
  await store.write({ name: "Side", address: null });
  await store.write(confirmed);
  assert.deepEqual(await store.read(), confirmed);
  await deleteAccountFolder(alias, id);
  await assert.rejects(store.write(confirmed), CodexHomeChanged);
  assert.equal(await store.read(), undefined);
  assert.equal(existsSync(work), false);
  assert.deepEqual(readdirSync(real), ["codex-accounts"]);
});

void test("a save that meets a changed folder or a folder in the way gives what stops the turn", async (t) => {
  const data = fixture(t);
  const work = join(data, "codex-accounts", id);
  const file = join(work, "provider.json");
  assert.ok((await saveForTurn(file, confirmed)) instanceof CodexHomeChanged);
  mkdirSync(work, { recursive: true, mode: 0o700 });
  chmodSync(work, 0);
  try {
    assert.ok((await saveForTurn(file, confirmed)) instanceof CodexHomeChanged);
  } finally {
    chmodSync(work, 0o700);
  }
  for (const inTheWay of [file, `${file}.next`]) {
    mkdirSync(inTheWay);
    assert.ok((await saveForTurn(file, confirmed)) instanceof InvalidProviderFile, inTheWay);
    rmSync(inTheWay, { recursive: true });
  }
  assert.equal(await saveForTurn(file, confirmed), undefined);
  assert.deepEqual(await providerStore(file).read(), confirmed);
});
