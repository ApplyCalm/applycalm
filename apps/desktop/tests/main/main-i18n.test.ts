// The main process's i18n loader selects the chosen language without falling back to English.
import assert from "node:assert/strict";
import { test } from "node:test";
import { followLanguage, startMainI18n } from "../../src/main/main-i18n.ts";

void test("startMainI18n loads Arabic and English from their own catalogs", async () => {
  const en = await startMainI18n("en");
  const ar = await startMainI18n("ar");
  assert.notEqual(ar.t("frame.settings"), en.t("frame.settings"));
  assert.notEqual(ar.t("menu.edit.copy"), en.t("menu.edit.copy"));
  assert.equal(en.language, "en");
  assert.equal(ar.language, "ar");
});

void test("what follows a change of language is said in the new one, and the menu only then changes", async () => {
  const text = await startMainI18n("en");
  const ar = await startMainI18n("ar");
  const said: string[] = [];
  const steps = {
    moved: () => said.push("menu"),
    after: () => said.push(text.t("notice.followUp")),
  };
  await followLanguage(text, "ar", steps);
  await followLanguage(text, "ar", steps);
  const title = ar.t("notice.followUp");
  assert.deepEqual(said, ["menu", title, title]);
});
