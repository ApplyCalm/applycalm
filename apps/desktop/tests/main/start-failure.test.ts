// What the system's box says of a start that failed: why, when the app knows, and where the
// details are (ARCHITECTURE §9, Next 100).
import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { NotPrivate } from "../../src/main/private-folder.ts";
import { startFailureWords } from "../../src/main/start-failure.ts";

// A made-up folder and log file (AGENTS.md, rule 8).
const FOLDER = "/Users/rana/Library/Application Support/ApplyCalm";
const LOG = `${FOLDER}/logs/errors.log`;
const system = new Error("EPERM: operation not permitted");
const notMade = new NotPrivate(FOLDER, false, system);
const notAlone = new NotPrivate(FOLDER, true, system);

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, the box says whether the data folder could not be made or not made the person's alone, and names it before the log file`, async () => {
    const text = await startMainI18n(language);
    const after = ["", text.t("errors.logged"), LOG];
    const log = { written: true, file: LOG };
    assert.deepEqual(startFailureWords(notMade, text, log).split("\n"), [
      text.t("errors.startNoFolder"),
      FOLDER,
      ...after,
    ]);
    assert.deepEqual(startFailureWords(notAlone, text, log).split("\n"), [
      text.t("errors.startNotPrivate"),
      FOLDER,
      ...after,
    ]);
    assert.notEqual(text.t("errors.startNoFolder"), "errors.startNoFolder");
    assert.notEqual(text.t("errors.startNotPrivate"), "errors.startNotPrivate");
    assert.notEqual(text.t("errors.startNoFolder"), text.t("errors.startNotPrivate"));
  });
}

void test("any other failed start names the log file alone, or says the details are lost", async () => {
  const text = await startMainI18n("en");
  const other = new Error("A made-up failure as the app starts");
  assert.equal(
    startFailureWords(other, text, { written: true, file: LOG }),
    `${text.t("errors.logged")}\n${LOG}`,
  );
  assert.equal(
    startFailureWords(other, text, { written: false, file: LOG }),
    `${text.t("errors.startLost")}\n${LOG}`,
  );
});

void test("the two languages say why in their own words", async () => {
  const en = await startMainI18n("en");
  const ar = await startMainI18n("ar");
  assert.notEqual(ar.t("errors.startNotPrivate"), en.t("errors.startNotPrivate"));
  assert.notEqual(ar.t("errors.startNoFolder"), en.t("errors.startNoFolder"));
});
