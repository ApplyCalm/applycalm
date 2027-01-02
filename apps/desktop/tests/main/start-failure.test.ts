// What the system's box says of a start that failed: why, when the app knows, and where the
// details are (ARCHITECTURE §9, Next 100).
import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { PolicyUnread } from "../../src/main/managed-policy.ts";
import { NotPrivate } from "../../src/main/private-folder.ts";
import { SignInsEncrypted } from "../../src/main/kept-sign-ins.ts";
import { NoSandbox } from "../../src/main/sandbox.ts";
import {
  emptyStartWords,
  notMovedWords,
  startFailureWords,
  stoppedBefore,
  workspaceTroubleWords,
} from "../../src/main/start-failure.ts";

// A made-up folder and log file (AGENTS.md, rule 8).
const FOLDER = "/Users/rana/Library/Application Support/ApplyCalm";
const LOG = `${FOLDER}/logs/errors.log`;
const system = new Error("EPERM: operation not permitted");
const notMade = new NotPrivate(FOLDER, false, system);
const notAlone = new NotPrivate(FOLDER, true, system);

void test("the box says whether the data folder could not be made or not made the person's alone, and names it before the log file", async () => {
  const text = await startMainI18n("en");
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

void test("the box says which package opens when this one may not", async () => {
  const text = await startMainI18n("en");
  const log = { written: true, file: LOG };
  const where = `${text.t("errors.logged")}\n${LOG}`;
  const unsigned = startFailureWords(new SignInsEncrypted(FOLDER), text, log);
  assert.equal(unsigned, `${text.t("errors.startUnsigned")}\n\n${where}`);
  assert.match(unsigned, /Releases/);
  const open = startFailureWords(new NoSandbox(), text, log);
  assert.equal(open, `${text.t("errors.startNoSandbox")}\n\n${where}`);
  assert.match(open, /\.deb/);
  // A refused start never reached the restored workspace, so the box blames the package alone.
  assert.equal(startFailureWords(new SignInsEncrypted(FOLDER), text, log, true), unsigned);
  assert.equal(startFailureWords(new NoSandbox(), text, log, true), open);
});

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

void test("a failed start on a workspace just restored says the one of before comes back", async () => {
  const text = await startMainI18n("en");
  const log = { written: true, file: LOG };
  assert.equal(
    startFailureWords(system, text, log, true),
    `${text.t("errors.startRestored")}\n\n${text.t("errors.logged")}\n${LOG}`,
  );
  assert.notEqual(text.t("errors.startRestored"), "errors.startRestored");
});

void test("the two languages say why in their own words", async () => {
  const en = await startMainI18n("en");
  const ar = await startMainI18n("ar");
  for (const key of ["errors.startNotPrivate", "errors.startNoFolder"] as const) {
    assert.notEqual(ar.t(key), en.t(key));
    assert.notEqual(ar.t(key), key);
  }
});

void test("the box says whether the saved work is damaged or from a newer version", async () => {
  const text = await startMainI18n("en");
  const where = `${text.t("errors.logged")}\n${LOG}`;
  const log = { written: true, file: LOG };
  const damaged = workspaceTroubleWords("damaged", text, log);
  const newer = workspaceTroubleWords("newer", text, log);
  assert.deepEqual(damaged, {
    message: text.t("errors.startDamaged"),
    detail: `${text.t("errors.startDamagedDetail")}\n\n${where}`,
    ways: ["restore", "empty", "quit"],
    quitFirst: false,
  });
  // A file that is whole keeps the two ways it had, as this build alone can't use what is in it.
  const misread = workspaceTroubleWords("misread", text, log);
  assert.deepEqual([misread.ways, misread.quitFirst], [["restore", "quit"], false]);
  assert.equal(misread.message, text.t("errors.startMisread"));
  assert.ok(misread.detail.startsWith(text.t("errors.startMisreadDetail")));
  // A database that is gone leaves the same ways as a damaged one.
  const missing = workspaceTroubleWords("missing", text, log);
  assert.deepEqual(missing, {
    ...damaged,
    detail: `${text.t("errors.startMissingDetail")}\n\n${where}`,
  });
  assert.deepEqual(newer, {
    message: text.t("errors.startNewer"),
    detail: `${text.t("errors.startNewerDetail")}\n\n${where}`,
    // An empty start would only hide work that the newest version opens.
    ways: ["restore", "quit"],
    quitFirst: true,
  });
  assert.match(newer.detail, /Releases/);
  // With no copy to restore, the person still reads where to turn.
  for (const { detail } of [damaged, missing, misread])
    assert.match(detail, /GitHub\. Don’t post /);
});

void test("only a file that can't be read is called damaged, in both languages", async () => {
  const log = { written: true, file: LOG };
  for (const [language, word, gone] of [
    ["en", /damaged/i, /is missing/],
    ["ar", /تالف/, /مفقود/],
  ] as const) {
    const text = await startMainI18n(language);
    const said = (trouble: "damaged" | "missing" | "misread") => {
      const { message, detail } = workspaceTroubleWords(trouble, text, log);
      return `${message}\n${detail}`;
    };
    assert.match(said("damaged"), word);
    assert.doesNotMatch(said("misread"), word);
    assert.doesNotMatch(said("missing"), word);
    assert.match(said("missing"), gone);
  }
});

void test("the box of a failed move names an open file and a full disk", async () => {
  const log = { written: true, file: LOG };
  for (const [language, disk] of [
    ["en", /disk may be full/],
    ["ar", /القرص/],
  ] as const) {
    const text = await startMainI18n(language);
    const { message, detail } = notMovedWords(text, log);
    assert.equal(message, text.t("errors.startNotMoved"));
    assert.match(detail, disk);
    // It names the button the person presses again.
    assert.ok(detail.includes(text.t("errors.startEmpty")));
  }
});

void test("the question before an empty start says what goes out of sight and where it is kept", async () => {
  const aside = `${FOLDER}/workspace-damaged-20270102-090000`;
  for (const language of ["en", "ar"] as const) {
    const text = await startMainI18n(language);
    const { message, detail } = emptyStartWords(text, aside);
    assert.equal(message, text.t("errors.startEmptyAsk"));
    assert.deepEqual(detail.split("\n"), [
      text.t("errors.startEmptyKeeps"),
      aside,
      "",
      text.t("errors.startEmptyHides"),
      "",
      text.t("errors.startEmptyLater"),
    ]);
    // It names the page of Settings as the app does.
    assert.ok(detail.includes(text.t("settings.data.nav")));
  }
  const { detail } = emptyStartWords(await startMainI18n("en"), aside);
  for (const lost of ["applications", "profile", "CVs", "answers"])
    assert.ok(detail.includes(lost), lost);
});

void test("a start that stopped for its folder or its package never looks at the workspace", () => {
  for (const cause of [notMade, notAlone, new SignInsEncrypted(FOLDER), new NoSandbox()])
    assert.equal(stoppedBefore(cause), true);
  assert.equal(stoppedBefore(system), false);
});

void test("the box names the organisation's file it can't use, and the start stopped before the workspace", async () => {
  const text = await startMainI18n("en");
  const file = "/etc/applycalm/policy.json";
  const cause = new PolicyUnread(file, new SyntaxError("Unexpected end of JSON input"));
  assert.equal(stoppedBefore(cause), true);
  const box = startFailureWords(cause, text, { written: true, file: LOG });
  assert.deepEqual(box.split("\n"), [
    text.t("errors.startPolicy"),
    file,
    "",
    text.t("errors.logged"),
    LOG,
  ]);
  assert.match(box, /Your organization/);
});
