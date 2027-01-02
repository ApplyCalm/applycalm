import assert from "node:assert/strict";
import { test } from "node:test";
import { AppSettings } from "../../src/settings/app-settings.ts";
import { TestBox } from "../../../../packages/core/tests/phone-side/test-box.ts";

const FIRST = { language: "system", appearance: "system" };
/** Whether the person turned the lock screen off is lost too, and it names employers. */
const LOST = { ...FIRST, lockScreen: false };

async function started(box: TestBox): Promise<AppSettings> {
  const settings = new AppSettings(box);
  await settings.start();
  return settings;
}

void test("the phone follows the system until the person chooses, and keeps each choice", async () => {
  const box = new TestBox();
  const settings = new AppSettings(box);
  assert.deepEqual(settings.view(), { choices: undefined, unread: false });
  await settings.start();
  assert.deepEqual(settings.view(), { choices: FIRST, unread: false });
  let told = 0;
  const leave = settings.listen(() => {
    told += 1;
  });
  await settings.choose({ language: "ar" });
  await settings.choose({ appearance: "dark" });
  await settings.choose({ notices: "the public key of a computer" });
  assert.equal(told, 3);
  leave();
  const again = await started(box);
  const choices = {
    language: "ar",
    appearance: "dark",
    notices: "the public key of a computer",
  };
  assert.deepEqual(again.view(), { choices, unread: false });
});

void test("choices that cannot be read are said to be lost, and a new choice ends that", async () => {
  const box = new TestBox();
  for (const damaged of ["{}", '{"language":"xx","appearance":"dark"}', "nonsense"]) {
    box.text = damaged;
    assert.deepEqual((await started(box)).view(), { choices: LOST, unread: true });
  }
  box.fault = new Error("The safe is locked.");
  const settings = await started(box);
  assert.deepEqual(settings.view(), { choices: LOST, unread: true });
  await settings.choose({ appearance: "light" });
  const choices = { ...LOST, appearance: "light" };
  assert.deepEqual(settings.view(), { choices, unread: false });
});

void test("choices that a phone locked again could not give are not taken for lost", async () => {
  const box = new TestBox();
  await (await started(box)).choose({ notices: "the public key of a computer" });
  const settings = new AppSettings(box);
  box.fault = new Error("The safe is locked.");
  assert.equal(await settings.start(() => false), false);
  assert.deepEqual(settings.view(), { choices: undefined, unread: false });
  box.fault = undefined;
  assert.equal(await settings.start(() => false), true);
  assert.equal(settings.view().choices?.notices, "the public key of a computer");
});

void test("a choice the phone cannot keep fails, and the one before it stays", async () => {
  const box = new TestBox();
  const settings = await started(box);
  box.fault = new Error("The safe is locked.");
  await assert.rejects(settings.choose({ appearance: "dark" }));
  assert.deepEqual(settings.view().choices, FIRST);
});

void test("two choices made close together are both kept", async () => {
  const box = new TestBox();
  const settings = await started(box);
  await Promise.all([settings.choose({ appearance: "dark" }), settings.choose({ language: "ar" })]);
  const choices = { language: "ar", appearance: "dark" };
  assert.deepEqual(settings.view().choices, choices);
  assert.deepEqual((await started(box)).view().choices, choices);
});

void test("choices from before the lock screen are read, and turning that off is kept", async () => {
  const box = new TestBox();
  box.text = JSON.stringify(FIRST);
  const settings = await started(box);
  assert.deepEqual(settings.view(), { choices: FIRST, unread: false });
  await settings.choose({ lockScreen: false });
  assert.deepEqual((await started(box)).view().choices, { ...FIRST, lockScreen: false });
});
