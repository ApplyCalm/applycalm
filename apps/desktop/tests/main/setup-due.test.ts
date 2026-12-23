import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { startSettings } from "../../src/main/setup-due.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-setup-"));
after(() => rmSync(root, { recursive: true, force: true }));
const freshFolder = () => mkdtempSync(join(root, "data-"));

void test("a new data folder opens on the set-up, and still does after the app stops halfway", async () => {
  const folder = freshFolder();
  const file = join(folder, "settings.json");
  const first = { settings: { language: "ar", appearance: "system", setup: "welcome" } };
  assert.deepEqual(await startSettings(file, ["ar-EG"]), first);
  // What a first start leaves behind it.
  mkdirSync(join(folder, "workspace"));
  assert.deepEqual(await startSettings(file, ["en-US"]), first);
});

void test("a person with a workspace or with settings never gets the set-up", async () => {
  const withWorkspace = freshFolder();
  mkdirSync(join(withWorkspace, "workspace"));
  const defaults = { language: "en", appearance: "system" };
  assert.deepEqual(await startSettings(join(withWorkspace, "settings.json"), ["en"]), {
    settings: defaults,
  });
  const withSettings = join(freshFolder(), "settings.json");
  writeFileSync(withSettings, JSON.stringify({ language: "en", appearance: "dark" }));
  assert.deepEqual(await startSettings(withSettings, ["ar"]), {
    settings: { language: "en", appearance: "dark" },
  });
});

void test("settings set aside as damaged do not open the set-up", async () => {
  const file = join(freshFolder(), "settings.json");
  writeFileSync(file, "not json");
  const { settings, setAside } = await startSettings(file, ["en"]);
  assert.equal(settings.setup, undefined);
  assert.equal(setAside, file.replace(".json", ".damaged.json"));
});

void test("the set-up keeps the step the person is at, and goes from the file once it is done", async () => {
  const file = join(freshFolder(), "settings.json");
  const { settings } = await startSettings(file, ["en"]);
  const keeper = settingsKeeper(file, settings);
  assert.equal((await keeper.change({ setup: "cvs" })).setup, "cvs");
  assert.equal((await keeper.change({ appearance: "dark" })).setup, "cvs");
  await keeper.change({ setup: "done" });
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {
    language: "en",
    appearance: "dark",
  });
  assert.equal((await startSettings(file, ["en"])).settings.setup, undefined);
});
