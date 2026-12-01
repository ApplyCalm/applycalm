import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { readSettings, settingsWriter, writeSettings } from "../../src/main/settings-store.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-settings-"));
after(() => rmSync(folder, { recursive: true, force: true }));
let count = 0;
const freshFile = (): string => join(folder, `settings-${(count += 1)}.json`);

void test("with no file yet, the language follows the system and the appearance follows it too", async () => {
  assert.deepEqual(await readSettings(freshFile(), ["ar-EG", "en-US"]), {
    language: "ar",
    appearance: "system",
  });
});

void test("written settings are read back after the file is closed", async () => {
  const file = freshFile();
  await writeSettings(file, { language: "en", appearance: "dark" });
  assert.deepEqual(await readSettings(file, ["ar"]), { language: "en", appearance: "dark" });
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { language: "en", appearance: "dark" });
});

void test("a file the app did not write is refused, not replaced by defaults", async () => {
  const file = freshFile();
  writeFileSync(file, '{"language":"fr","appearance":"dark"}');
  await assert.rejects(readSettings(file, ["en"]));
  writeFileSync(file, "not json");
  await assert.rejects(readSettings(file, ["en"]));
});

void test("two saves made at once are written in the order they were made", async () => {
  const file = freshFile();
  const save = settingsWriter(file);
  await Promise.all([
    save({ language: "en", appearance: "light" }),
    save({ language: "ar", appearance: "dark" }),
  ]);
  assert.deepEqual(await readSettings(file, ["en"]), { language: "ar", appearance: "dark" });
});
