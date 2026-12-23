import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { followUpWords } from "../../src/main/notice-words.ts";
import type { Settings } from "../../src/shared/settings.ts";

const said = async (many: number, choices: Pick<Settings, "language" | "digits">) => {
  const { t } = await startMainI18n(choices.language);
  return followUpWords(t, many, { appearance: "system", ...choices });
};

void test("one reminder and several say so, and neither has a name or a role to say", async () => {
  assert.deepEqual(await said(1, { language: "en" }), {
    title: "Time to follow up",
    body: "One application you sent is due for a follow-up.",
  });
  assert.equal(
    (await said(1200, { language: "en" })).body,
    "Applications due for a follow-up: 1,200",
  );
});

void test("the number is in the digits the person chose", async () => {
  assert.match((await said(12, { language: "ar" })).body, /12$/);
  assert.match((await said(12, { language: "ar", digits: "arab" })).body, /١٢$/);
});
