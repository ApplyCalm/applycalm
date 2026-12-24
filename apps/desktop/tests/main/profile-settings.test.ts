// What a change of the browser's profiles makes of the settings (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  withDefault,
  withFound,
  withName,
  withoutGone,
  withoutProfile,
  withProfile,
} from "../../src/main/profile-settings.ts";
import { readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import {
  defaultProfile,
  MOST_PROFILES,
  PROFILE_NAME_MAX,
  profileOr,
  profilesOf,
} from "../../src/shared/browser-profiles.ts";
import { nameTaken } from "../../src/shared/profile-names.ts";
import { isSettings, type Settings, SettingsChangeSchema } from "../../src/shared/settings.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-profiles-"));
after(() => rmSync(folder, { recursive: true, force: true }));

const idOf = (at: number) => `0f8fad5b-d9cb-469f-a165-${String(at).padStart(12, "0")}`;
const WORK = idOf(1);
const PLAIN: Settings = { language: "en", appearance: "system" };
const TWO = withProfile(PLAIN, "Work", WORK);

void test("with nothing in the settings there is the first profile alone, and it is the default", () => {
  assert.deepEqual(profilesOf(PLAIN), [{ id: "1", name: undefined }]);
  assert.equal(defaultProfile(PLAIN), "1");
});

void test("a profile added comes after the first, which stays the default", () => {
  assert.deepEqual(profilesOf(TWO), [
    { id: "1", name: undefined },
    { id: WORK, name: "Work" },
  ]);
  assert.equal(defaultProfile(TWO), "1");
  assert.equal(isSettings(TWO), true);
});

void test("the first profile takes a name and stays the first", () => {
  const named = withName(TWO, { id: "1", name: "Private" });
  assert.deepEqual(profilesOf(named), [
    { id: "1", name: "Private" },
    { id: WORK, name: "Work" },
  ]);
  const again = withName(withName(named, { id: "1", name: "Home" }), { id: WORK, name: "Studio" });
  assert.deepEqual(
    profilesOf(again).map(({ name }) => name),
    ["Home", "Studio"],
  );
});

void test("no two profiles have one name", () => {
  assert.throws(() => withProfile(TWO, "Work"));
  assert.throws(() => withName(TWO, { id: "1", name: "Work" }));
  assert.deepEqual(withName(TWO, { id: WORK, name: "Work" }), TWO, "its own name is no clash");
});

void test("the word the app calls the first profile by is taken in every language of the app", () => {
  for (const word of ["Main", "الرئيسي"]) {
    assert.throws(() => withProfile(TWO, word), /has this name/, word);
    assert.throws(() => withName(TWO, { id: WORK, name: word }), /has this name/, word);
    assert.equal(nameTaken(TWO, word, WORK), true);
    assert.equal(nameTaken(TWO, word, "1"), false, "the first one can keep it as its own name");
    // Once the first has a name of its own, nothing on screen says the word any more.
    const named = withName(TWO, { id: "1", name: "Private" });
    assert.equal(profilesOf(withName(named, { id: WORK, name: word }))[1]?.name, word);
  }
});

void test("there are only as many profiles as the app keeps", () => {
  let full: Settings = PLAIN;
  for (let at = 1; at <= MOST_PROFILES; at += 1)
    full = withProfile(full, `Profile ${at}`, idOf(at));
  assert.equal(profilesOf(full).length, MOST_PROFILES + 1);
  assert.throws(() => withProfile(full, "One more"));
  assert.equal(isSettings(withName(full, { id: "1", name: "Private" })), true);
});

void test("a removed profile leaves its id for the next start, and the first as the default", () => {
  const left = withoutProfile(withDefault(TWO, WORK), WORK);
  assert.deepEqual(profilesOf(left), [{ id: "1", name: undefined }]);
  assert.equal(defaultProfile(left), "1");
  assert.deepEqual(left.goneBrowserProfiles, [WORK]);
  assert.equal(isSettings(left), true);
  assert.deepEqual(withoutGone(left, []), left);
  assert.deepEqual(withoutGone(left, [WORK]).goneBrowserProfiles, []);
});

void test("the first profile can never be removed, nor be one the next start deletes", () => {
  assert.throws(() => withoutProfile(TWO, "1"));
  assert.equal(isSettings({ ...TWO, goneBrowserProfiles: ["1"] }), false);
});

void test("a change of a profile that is not there is refused", () => {
  assert.throws(() => withDefault(TWO, idOf(2)));
  assert.throws(() => withName(TWO, { id: idOf(2), name: "Other" }));
  assert.throws(() => withoutProfile(TWO, idOf(2)));
});

void test("an application whose profile is gone is in the default one", () => {
  const work = withDefault(TWO, WORK);
  assert.equal(profileOr(work, "1"), "1");
  assert.equal(profileOr(work, idOf(2)), WORK);
  assert.equal(profileOr({ ...TWO, browserProfile: idOf(2) }, undefined), "1");
});

void test("a folder the settings lost comes back as a profile, each with a name of its own", () => {
  const found = withFound(TWO, [WORK, idOf(2), idOf(3)], "Found");
  assert.deepEqual(
    profilesOf(found).map(({ name }) => name),
    [undefined, "Work", "Found", "Found 2"],
  );
  assert.equal(withFound(TWO, [WORK], "Found"), TWO);
  const removed = withoutProfile(TWO, WORK);
  assert.equal(withFound(removed, [WORK], "Found"), removed, "one the person removed stays gone");
  const long = "x".repeat(PROFILE_NAME_MAX);
  const twice = withFound(withProfile(PLAIN, long, WORK), [idOf(2)], long);
  assert.equal(profilesOf(twice)[2]?.name, `${"x".repeat(PROFILE_NAME_MAX - 2)} 2`);
  assert.equal(isSettings(twice), true);
});

void test("the profiles stay through a change of something else, and no page sets them", async () => {
  const profiles = withoutProfile(withProfile(withDefault(TWO, WORK), "Studio", idOf(2)), idOf(2));
  const file = join(folder, "settings.json");
  const expected = { ...profiles, appearance: "dark" };
  assert.deepEqual(await settingsKeeper(file, profiles).change({ appearance: "dark" }), expected);
  assert.deepEqual((await readSettings(file, ["en"])).settings, expected);
  assert.equal("browserProfiles" in SettingsChangeSchema.fields, false);
});
