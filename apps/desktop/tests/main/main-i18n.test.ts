// The main process's i18n loader selects the chosen language without falling back to English.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../src/main/main-i18n.ts";

void test("startMainI18n loads Arabic and English from their own catalogs", async () => {
  const en = await startMainI18n("en");
  const ar = await startMainI18n("ar");
  assert.notEqual(ar.t("frame.settings"), en.t("frame.settings"));
  assert.notEqual(ar.t("menu.edit.copy"), en.t("menu.edit.copy"));
  assert.equal(en.language, "en");
  assert.equal(ar.language, "ar");
});
