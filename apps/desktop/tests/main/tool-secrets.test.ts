import { deepEqual, equal, throws } from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { type Encryption, SecretUnreadable, toolSecrets } from "../../src/main/tool-secrets.ts";

/** An encryption of the test's own, which only a value it made opens. */
const mirrored: Encryption = {
  available: () => true,
  encrypt: (text) => Buffer.from(`key:${text}`).toString("base64"),
  decrypt: (text) => {
    const read = Buffer.from(text, "base64").toString();
    if (!read.startsWith("key:")) throw new Error("Another computer encrypted this");
    return read.slice(4);
  },
};

async function fileIn(context: TestContext): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "applycalm-secrets-"));
  context.after(() => rm(folder, { recursive: true, force: true }));
  return join(folder, "provider-secrets.json");
}

void test("a value is kept encrypted, in a file only the person reads, and opens at the next start", async (context) => {
  const file = await fileIn(context);
  const secrets = toolSecrets(file, mirrored);
  await secrets.set("claude", { TOKEN: secrets.encrypt("made-up-value") });
  equal(secrets.open("claude", "TOKEN"), "made-up-value");
  equal((await readFile(file, "utf8")).includes("made-up-value"), false);
  if (process.platform !== "win32") equal((await stat(file)).mode & 0o777, 0o600);
  equal(toolSecrets(file, mirrored).open("claude", "TOKEN"), "made-up-value");
});

void test("one provider's values leave the others' alone", async (context) => {
  const secrets = toolSecrets(await fileIn(context), mirrored);
  await secrets.set("claude", { TOKEN: secrets.encrypt("one") });
  await secrets.set("grok", { TOKEN: secrets.encrypt("two") });
  await secrets.set("claude", {});
  deepEqual(secrets.of("claude"), {});
  equal(secrets.open("grok", "TOKEN"), "two");
});

void test("a value that is gone, damaged or from another computer says so", async (context) => {
  const file = await fileIn(context);
  const secrets = toolSecrets(file, mirrored);
  throws(() => secrets.open("claude", "TOKEN"), SecretUnreadable);
  await secrets.set("claude", { TOKEN: Buffer.from("other").toString("base64") });
  throws(() => secrets.open("claude", "TOKEN"), SecretUnreadable);
  await writeFile(file, "{ half a file");
  const next = toolSecrets(file, mirrored);
  throws(() => next.open("claude", "TOKEN"), SecretUnreadable);
  await next.set("claude", { TOKEN: next.encrypt("typed again") });
  equal(next.open("claude", "TOKEN"), "typed again");
});

void test("a reading keeps the values it found, whatever is saved after it", async (context) => {
  const secrets = toolSecrets(await fileIn(context), mirrored);
  await secrets.set("claude", { TOKEN: secrets.encrypt("one") });
  const now = secrets.now();
  await secrets.set("claude", { TOKEN: secrets.encrypt("two") });
  equal(now.open("claude", "TOKEN"), "one");
  equal(secrets.open("claude", "TOKEN"), "two");
});

void test("a removed value leaves the file at the next save when it could not at its own", async (context) => {
  const file = await fileIn(context);
  const secrets = toolSecrets(file, mirrored);
  const sealed = secrets.encrypt("made-up-value");
  await secrets.set("claude", { TOKEN: sealed });
  // A folder where the next write puts its file makes that write fail once the settings are saved.
  await secrets.set("claude", {}, async (stand) => {
    stand();
    await mkdir(`${file}.next`);
  });
  deepEqual(secrets.of("claude"), {});
  equal((await readFile(file, "utf8")).includes(sealed), true);
  await rmdir(`${file}.next`);
  await secrets.set("claude", {});
  equal((await readFile(file, "utf8")).includes(sealed), false);
});

void test("the values of a removed setup go, at the next save where the file can't be written", async (context) => {
  const file = await fileIn(context);
  const secrets = toolSecrets(file, mirrored);
  const sealed = secrets.encrypt("made-up-value");
  await secrets.set("claude", { TOKEN: sealed });
  await secrets.set("grok", { TOKEN: secrets.encrypt("another-value") });
  await mkdir(`${file}.next`);
  await secrets.drop("claude");
  deepEqual(secrets.of("claude"), {});
  await rmdir(`${file}.next`);
  await secrets.settle();
  equal((await readFile(file, "utf8")).includes(sealed), false);
  equal(toolSecrets(file, mirrored).open("grok", "TOKEN"), "another-value");
});

void test("nothing is written while nothing changes", async (context) => {
  const file = await fileIn(context);
  await toolSecrets(file, mirrored).set("pi", {});
  equal(await stat(file).catch(() => "missing"), "missing");
});
