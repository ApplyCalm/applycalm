import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import {
  followUpDaysOf,
  keepsAwake,
  noticesOf,
  parseSettings,
  type Settings,
  SettingsChangeSchema,
  settleDaysOf,
  weeklyGoalOf,
} from "../../src/shared/settings.ts";
import { readSettings, settingsKeeper, writeSettings } from "../../src/main/settings-store.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-settings-"));
after(() => rmSync(folder, { recursive: true, force: true }));
let count = 0;
const freshFile = (): string => join(folder, `settings-${(count += 1)}.json`);

void test("with no file yet, the language follows the system and the appearance follows it too", async () => {
  assert.deepEqual(await readSettings(freshFile(), ["ar-EG", "en-US"]), {
    settings: { language: "ar", appearance: "system" },
  });
});

void test("written settings are read back after the file is closed, as 0600", async () => {
  const file = freshFile();
  const previous = process.umask(0o022);
  try {
    await writeSettings(file, { language: "en", appearance: "dark" });
  } finally {
    process.umask(previous);
  }
  assert.deepEqual(await readSettings(file, ["ar"]), {
    settings: { language: "en", appearance: "dark" },
  });
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { language: "en", appearance: "dark" });
  assert.equal(statSync(file).mode & 0o777, keptMode(0o600));
});

// The owner chose on 2026-12-01: keep the file aside under a new name, start from the defaults.
void test("a file the app cannot read is set aside, and the app starts from the defaults", async () => {
  for (const text of ['{"language":"fr","appearance":"dark"}', "not json", "", "null"]) {
    const file = freshFile();
    writeFileSync(file, text);
    const setAside = file.replace(/\.json$/, ".damaged.json");
    assert.deepEqual(await readSettings(file, ["ar-EG"]), {
      settings: { language: "ar", appearance: "system" },
      setAside,
    });
    assert.equal(readFileSync(setAside, "utf8"), text);
    assert.equal(existsSync(file), false);
  }
});

void test("a file set aside before stays when another one cannot be read", async () => {
  const file = freshFile();
  const asides = [];
  for (const text of ["first", "second", "third"]) {
    writeFileSync(file, text);
    asides.push((await readSettings(file, ["en"])).setAside ?? "");
  }
  assert.deepEqual(
    asides,
    [".damaged.json", ".damaged-2.json", ".damaged-3.json"].map((end) =>
      file.replace(/\.json$/, end),
    ),
  );
  assert.deepEqual(
    asides.map((aside) => readFileSync(aside, "utf8")),
    ["first", "second", "third"],
  );
});

void test("two changes made at once both reach the file", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const answers = await Promise.all([
    keeper.change({ language: "ar" }),
    keeper.change({ appearance: "dark" }),
  ]);
  assert.deepEqual(answers, [
    { language: "ar", appearance: "system" },
    { language: "ar", appearance: "dark" },
  ]);
  assert.deepEqual(keeper.current(), { language: "ar", appearance: "dark" });
  assert.deepEqual(await readSettings(file, ["en"]), {
    settings: { language: "ar", appearance: "dark" },
  });
});

void test("a change that cannot be saved is not kept, and the next change still runs", async () => {
  const missing = join(folder, `missing-${(count += 1)}`);
  const keeper = settingsKeeper(join(missing, "settings.json"), {
    language: "en",
    appearance: "system",
  });
  await assert.rejects(keeper.change({ language: "ar" }));
  assert.deepEqual(keeper.current(), { language: "en", appearance: "system" });
  mkdirSync(missing);
  assert.deepEqual(await keeper.change({ appearance: "dark" }), {
    language: "en",
    appearance: "dark",
  });
});

void test("codexPath and codexModel save when set and clear cleanly when set to empty strings", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const saved = await keeper.change({
    codexPath: "  /opt/custom/codex  ",
    codexModel: "gpt-6.2-astra",
    codexEffort: " max ",
    codexServiceTier: "priority",
  });
  assert.deepEqual(saved, {
    language: "en",
    appearance: "system",
    codexPath: "/opt/custom/codex",
    codexModel: "gpt-6.2-astra",
    codexEffort: "max",
    codexServiceTier: "priority",
  });
  const cleared = await keeper.change({
    codexPath: "",
    codexModel: "",
    codexEffort: "",
    codexServiceTier: "",
  });
  assert.deepEqual(cleared, { language: "en", appearance: "system" });
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {
    language: "en",
    appearance: "system",
  });
});

const ACCOUNTS = [{ id: "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07", name: "Work" }];
const OTHER_ACCOUNT = "codex-7a1e9c3b-2d4f-4b6a-8c0e-5f7d9b1a3c2e";

void test("an edit saves what it makes of the settings the change before it left", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const first = keeper.change({ appearance: "dark" });
  const edited = keeper.edit((current) => ({ ...current, codexAccounts: ACCOUNTS }));
  await first;
  assert.deepEqual(await edited, {
    language: "en",
    appearance: "dark",
    codexAccounts: ACCOUNTS,
  });
  assert.deepEqual((await readSettings(file, ["en"])).settings, await edited);
});

void test("who listens hears each saved change once it is the current one, and no change that failed", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const heard: string[] = [];
  keeper.onSaved(() => heard.push(keeper.current().language));
  await keeper.change({ language: "ar" });
  assert.deepEqual(heard, ["ar"]);
  const gone = settingsKeeper(join(folder, "gone", "settings.json"), {
    language: "en",
    appearance: "system",
  });
  gone.onSaved(() => heard.push("failed"));
  await assert.rejects(gone.change({ language: "ar" }));
  assert.deepEqual(heard, ["ar"]);
});

void test("an edit that changes nothing writes nothing", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  assert.equal(await keeper.edit((current) => current), keeper.current());
  assert.equal(existsSync(file), false);
});

/** Codex accounts with made-up ids and names, more than the settings may hold. */
const tooMany = Array.from({ length: 21 }, (_, index) => ({
  id: `codex-0d8f2a6e-5b1c-4f7a-9e3d-${String(index).padStart(12, "0")}`,
  name: `Account ${index}`,
}));

void test("settings the schema refuses, such as a 21st Codex account, are neither saved nor kept", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  await assert.rejects(keeper.edit((current) => ({ ...current, codexAccounts: tooMany })));
  assert.equal(existsSync(file), false);
  assert.deepEqual(keeper.current(), { language: "en", appearance: "system" });
  assert.deepEqual(await keeper.change({ appearance: "dark" }), {
    language: "en",
    appearance: "dark",
  });
});

void test("how the app tells of what waits, and the computer's sleep, are saved with the rest", async () => {
  const file = freshFile();
  const first: Settings = { language: "en", appearance: "system" };
  assert.equal(noticesOf(first), "banner");
  assert.equal(keepsAwake(first), true);
  assert.equal(settleDaysOf(first), 7);
  assert.equal(followUpDaysOf(first), 7);
  assert.equal(weeklyGoalOf(first), 0);
  const keeper = settingsKeeper(file, first);
  await keeper.change({ notices: "off" });
  await keeper.change({ keepAwake: false });
  await keeper.change({ settleAfterDays: 0 });
  await keeper.change({ followUpAfterDays: 0 });
  await keeper.change({ weeklyGoal: 5 });
  await keeper.change({ digits: "arab" });
  await keeper.change({ activity: "detailed" });
  await keeper.change({ browserLook: "dark" });
  const saved = await keeper.change({ language: "ar" });
  assert.deepEqual(await readSettings(file, ["en"]), { settings: saved });
  assert.equal(saved.digits, "arab");
  assert.equal(saved.activity, "detailed");
  assert.equal(saved.browserLook, "dark");
  assert.throws(() => parseSettings({ ...saved, digits: "roman" }));
  assert.throws(() => parseSettings({ ...saved, activity: "raw" }));
  // The app's own look is a choice as the others are, and is saved as one.
  assert.equal((await keeper.change({ browserLook: "system" })).browserLook, "system");
  assert.equal(noticesOf(saved), "off");
  assert.equal(keepsAwake(saved), false);
  assert.equal(settleDaysOf(saved), 0);
  assert.equal(followUpDaysOf(saved), 0);
  assert.equal(weeklyGoalOf(saved), 5);
});

void test("each provider's menu models are saved beside the others', and showing all drops them", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const codex = { source: "codex", hidden: ["gpt-old"], order: [] } as const;
  const grok = { source: "grok", hidden: [], order: ["fast", "deep"] } as const;
  await keeper.change({ menuModels: codex });
  await keeper.change({ menuModels: grok });
  await keeper.change({ appearance: "dark" });
  const { settings } = await readSettings(file, ["en"]);
  assert.deepEqual(settings.menuModels, [codex, grok]);
  await keeper.change({ menuModels: { ...codex, hidden: [] } });
  assert.deepEqual(keeper.current().menuModels, [grok]);
  await keeper.change({ menuModels: { ...grok, order: [] } });
  assert.equal("menuModels" in keeper.current(), false);
  assert.throws(() => parseSettings({ ...settings, menuModels: [{ ...codex, source: "other" }] }));
});

void test("Settings cannot activate a held free model or an unreviewed direct provider", () => {
  const accepts = Schema.is(SettingsChangeSchema);
  assert.ok(accepts({ openCode: { source: "direct", model: "openai/sample" } }));
  assert.ok(!accepts({ openCode: { source: "free", model: "opencode/hy4-flash-free" } }));
  assert.ok(!accepts({ openCode: { source: "direct", model: "unknown/sample" } }));
  const saved = { language: "en", appearance: "system" };
  for (const openCode of [
    { source: "free", model: "opencode/hy4-flash-free" },
    { source: "direct", model: "unknown/sample" },
  ])
    assert.throws(() => parseSettings({ ...saved, openCode }));
});

void test("the active Pi model replaces OpenCode, invalidates consent and can be replaced", async () => {
  const openCode = { source: "direct", model: "openai/sample" } as const;
  const initial = { language: "ar", appearance: "light", openCode } as const;
  const keeper = settingsKeeper(freshFile(), initial);
  const read = Schema.decodeUnknownSync(SettingsChangeSchema);
  const piModel = openCode.model;
  const next = await keeper.change(read({ piModel }));
  assert.equal(next.openCode, undefined);
  assert.equal(next.piModel, piModel);
  assert.equal(keeper.recipientRevision(), 1);
  assert.deepEqual(await keeper.change({ openCode }), initial);
  assert.equal(keeper.recipientRevision(), 2);
  assert.throws(() => read({ piModel: "other/sample" }));
  assert.throws(() => read({ piModel, openCode }));
});

void test("Pi effort belongs to its model and clears on default or provider change", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "light" });
  const read = Schema.decodeUnknownSync(SettingsChangeSchema);
  const piModel = "openai/sample";
  const pick = read({ piModel, piEffort: "off" });
  await keeper.change(pick);
  await keeper.change({ appearance: "dark" });
  assert.equal((await readSettings(file, [])).settings.piEffort, "off");
  assert.equal((await keeper.change({ piModel })).piEffort, undefined);
  await keeper.change(pick);
  assert.equal((await keeper.change({ piModel: "openai/plain" })).piEffort, undefined);
  await keeper.change(pick);
  const openCode = { model: piModel, source: "direct" } as const;
  assert.equal((await keeper.change({ openCode })).piEffort, undefined);
  assert.throws(() => read({ piEffort: "low" }));
  assert.throws(() => read({ piModel, piEffort: "unknown" }));
});

void test("keeping providers in the job menu leaves the default and its consent alone", async () => {
  const file = freshFile();
  const initial = { language: "en", appearance: "light", codexModel: "example" } as const;
  const keeper = settingsKeeper(file, initial);
  const read = Schema.decodeUnknownSync(SettingsChangeSchema);
  await keeper.change(read({ piInPicker: true }));
  await keeper.change(read({ directInPicker: true }));
  assert.deepEqual((await readSettings(file, [])).settings, {
    ...initial,
    piInPicker: true,
    directInPicker: true,
  });
  assert.equal(keeper.recipientRevision(), 0);
  await keeper.change({ piModel: "openai/sample" });
  const openCode = { source: "direct", model: "mistral/example" } as const;
  await keeper.change({ openCode });
  await keeper.change(read({ piInPicker: false }));
  assert.deepEqual((await readSettings(file, [])).settings, {
    ...initial,
    openCode,
    directInPicker: true,
  });
  assert.throws(() => read({ piInPicker: "yes" }));
  assert.throws(() => read({ directInPicker: 1 }));
});

void test("a provider taken out of the job menu stays out until the person puts it back", async () => {
  const file = freshFile();
  const initial = { language: "en", appearance: "light", cliModel: "grok/one" } as const;
  const keeper = settingsKeeper(file, initial);
  const read = Schema.decodeUnknownSync(SettingsChangeSchema);
  await keeper.change(read({ menu: { provider: "claude", shown: false } }));
  await keeper.change(read({ menu: { provider: "codex", shown: false } }));
  await keeper.change(read({ menu: { provider: "claude", shown: false } }));
  await keeper.change({ appearance: "dark" });
  const saved = async () => (await readSettings(file, [])).settings;
  assert.deepEqual(await saved(), {
    ...initial,
    appearance: "dark",
    offMenu: ["codex", "claude"],
  });
  assert.equal(keeper.recipientRevision(), 0);
  for (const provider of ["codex", "claude"])
    await keeper.change(read({ menu: { provider, shown: true } }));
  assert.deepEqual(await saved(), { ...initial, appearance: "dark" });
  assert.throws(() => read({ menu: { provider: "pi", shown: false } }));
  assert.throws(() => read({ menu: { provider: "claude" } }));
});

void test("a model of a provider's own tool replaces the default before it, and only of a known provider", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, {
    language: "en",
    appearance: "light",
    piModel: "openai/sample",
  });
  const read = Schema.decodeUnknownSync(SettingsChangeSchema);
  await keeper.change(read({ cliModel: "kiro/one" }));
  await keeper.change({ appearance: "dark" });
  assert.equal(keeper.recipientRevision(), 1);
  const { settings } = await readSettings(file, []);
  assert.deepEqual(settings, { language: "en", appearance: "dark", cliModel: "kiro/one" });
  assert.equal((await keeper.change({ piModel: "openai/sample" })).cliModel, undefined);
  for (const cliModel of ["other/one", "kiro/", "kiro/--flag", "kiro/one\ntwo"])
    assert.throws(() => read({ cliModel }), Schema.SchemaError, cliModel);
});

void test("Phone access, Outside agents and their ports stay through a change of something else, and no page sets them", async () => {
  const file = freshFile();
  const kept = { phones: { on: true, port: 24_680 }, outsideAgents: { on: true, port: 24_681 } };
  const start = {
    language: "en",
    appearance: "system",
    ...kept,
    toldItStays: true,
    codexAccounts: [...ACCOUNTS, { id: OTHER_ACCOUNT, name: "Side", home: "/made-up/home" }],
    codexAccount: OTHER_ACCOUNT,
    ownCodex: { colour: "blue", showDetails: true },
    signedIn: { claude: "2026-12-03T11:00:00.000Z" },
    signedOut: ["claude"],
  } as const;
  await settingsKeeper(file, start).change({ appearance: "dark" });
  assert.deepEqual((await readSettings(file, ["en"])).settings, { ...start, appearance: "dark" });
  const change = Schema.decodeUnknownSync(SettingsChangeSchema)({ ...kept, toldItStays: false });
  assert.deepEqual(change, {});
});

// The settings of docs/T3_FEATURES.md's row on font size, contrast, motion, time format, send key
// and confirmations. A settings file that has none of them reads as the app was before them.
const INTERFACE = {
  textSize: "larger",
  contrast: "more",
  motion: "less",
  timeFormat: "24",
  sendKey: "modEnter",
  whileWorking: "queue",
  agentsAtOnce: 5,
  askBeforeArchive: false,
  askBeforeForget: false,
  toolVersions: false,
} as const;

void test("each interface choice is kept beside the ones before it, and read back", async () => {
  const file = freshFile();
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  for (const [name, value] of Object.entries(INTERFACE))
    await keeper.change(Schema.decodeUnknownSync(SettingsChangeSchema)({ [name]: value }));
  await keeper.change({ language: "ar" });
  const kept = { language: "ar", appearance: "system", ...INTERFACE };
  assert.deepEqual(keeper.current(), kept);
  assert.deepEqual(await readSettings(file, ["en"]), { settings: kept });
});

void test("an interface choice the app does not offer is refused", () => {
  const isChange = Schema.is(SettingsChangeSchema);
  assert.equal(isChange({ textSize: "large" }), true);
  assert.equal(isChange({ textSize: "huge" }), false);
  assert.equal(isChange({ contrast: 200 }), false);
  assert.equal(isChange({ motion: "none" }), false);
  assert.equal(isChange({ timeFormat: "h23" }), false);
  assert.equal(isChange({ sendKey: "shiftEnter" }), false);
  assert.equal(isChange({ whileWorking: "later" }), false);
  assert.equal(isChange({ agentsAtOnce: 0 }), false);
  assert.equal(isChange({ agentsAtOnce: 6 }), false);
  assert.equal(isChange({ askBeforeArchive: "no" }), false);
});
