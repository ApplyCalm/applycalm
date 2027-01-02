// What Settings says of a computer with Phone access on once its window closes. Some Linux desktops
// show no icon of an app without a window, and the app ends there with its window (app-icon.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../../../src/main/main-i18n.ts";
import { awakeWords } from "../../../../src/renderer/settings/phones/awake-words.ts";

void test("only where a desktop may show no icon does it say that the app can end with its window", async () => {
  // In this language i18next gives each message's key.
  const keys = (await startMainI18n("en")).getFixedT("cimode");
  assert.equal(awakeWords(keys, "other"), "settings.phones.awake settings.phones.awakeIcon");
  assert.equal(awakeWords(keys, "mac"), "settings.phones.awake");
  assert.equal(awakeWords(keys, "windows"), "settings.phones.awake");
});
