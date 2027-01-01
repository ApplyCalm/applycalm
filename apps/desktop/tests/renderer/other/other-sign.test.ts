// What the sidebar says beside the other computer's name, in both languages. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { otherSign } from "../../../src/renderer/other/other-sign.ts";
import { computerTitle } from "../../../src/renderer/other/other-words.ts";
import type { PairedComputer } from "../../../src/shared/other-computer.ts";

const wordsIn = async (lng: string, app: object) => {
  const i18n = createInstance();
  const interpolation = { escapeValue: false };
  await i18n.init({ lng, resources: { [lng]: { translation: app } }, interpolation });
  return i18n.t;
};
const [english, arabic] = [await wordsIn("en", en), await wordsIn("ar", ar)];

const need = (application: string) =>
  ({ application, company: null, role: null, kind: "question", key: "question 1" }) as const;
const PAIRED: PairedComputer = {
  state: "paired",
  connection: "open",
  opened: 1,
  name: "Reading room",
  host: "192.168.4.20",
  waiting: [],
  old: false,
};
const running = { application: "7", company: "Harbour Lane Books", role: "Shop manager" };

void test("the sign counts the applications that wait for the person there", () => {
  const view = { ...PAIRED, waiting: [need("7"), need("8"), need("9")] };
  assert.deepEqual(otherSign(english, view, "en"), {
    kind: "count",
    count: "3",
    words: "3 applications need you on \u2068Reading room\u2069",
  });
  assert.equal(
    otherSign(arabic, view, "ar")?.words,
    "3 طلبات بانتظارك على \u2068Reading room\u2069",
  );
});

void test("with none that waits, it says that the agent works there", () => {
  const view = { ...PAIRED, line: { running, entries: [] } };
  const works = { kind: "works", words: "The agent is working on \u2068Reading room\u2069" };
  assert.deepEqual(otherSign(english, view, "en"), works);
  assert.equal(otherSign(english, PAIRED, "en"), undefined);
});

void test("nothing is said while the other computer is away, and with none added", () => {
  const away = { ...PAIRED, connection: "away", waiting: [need("7")], old: true } as const;
  assert.equal(otherSign(english, away, "en"), undefined);
  assert.equal(otherSign(english, { state: "alone", removed: false }, "en"), undefined);
});

void test("the page has the other computer's name, where it gave one", () => {
  const { name: _, ...unnamed } = PAIRED;
  assert.equal(computerTitle(english, PAIRED), "Reading room");
  assert.equal(computerTitle(english, unnamed), "Your other computer");
});
