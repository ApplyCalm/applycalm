import assert from "node:assert/strict";
import { test } from "node:test";
import { findMessageFaults, type TextFile } from "../messages.ts";

const en = (text: string): TextFile => ({ path: "apps/desktop/locales/en/app.json", text });
const ar = (text: string): TextFile => ({ path: "apps/desktop/locales/ar/app.json", text });
const source = (text: string): TextFile => ({ path: "apps/desktop/src/renderer/App.tsx", text });
const messagesOf = (messages: TextFile[], sources: TextFile[]) =>
  findMessageFaults(messages, sources).map((finding) => finding.message);

const english = '{ "product": "ApplyCalm", "settings": { "label": "Language" } }';
const arabic = '{ "product": "ApplyCalm", "settings": { "label": "اللغة" } }';
const uses = source('t("product"); i18n.t("settings.label");');

void test("languages with the same keys, each used in the code, pass", () => {
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [uses]), []);
});

void test("a key that English has and Arabic lacks is a fault", () => {
  assert.deepEqual(messagesOf([en(english), ar('{ "product": "ApplyCalm" }')], [uses]), [
    'The key "settings.label" is missing.',
  ]);
});

void test("a key that only Arabic has is a fault", () => {
  const extra = '{ "product": "ApplyCalm", "settings": { "label": "اللغة", "old": "قديم" } }';
  assert.deepEqual(messagesOf([en(english), ar(extra)], [uses]), [
    'The key "settings.old" is not in the English file.',
  ]);
});

void test("an empty message is a fault", () => {
  const empty = '{ "product": " ", "settings": { "label": "اللغة" } }';
  assert.deepEqual(messagesOf([en(english), ar(empty)], [uses]), [
    'The key "product" has an empty message.',
  ]);
});

void test("an English key no code uses is a fault", () => {
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [source('t("product");')]), [
    'No code uses the key "settings.label".',
  ]);
});

void test("code that asks for a key English lacks is a fault", () => {
  const code = source('t("product"); t("settings.label"); t("settings.missing");');
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [code]), [
    'The code uses the key "settings.missing", which the English file lacks.',
  ]);
});

void test("a key built at run time is a fault", () => {
  for (const call of ["t(key)", "t(`settings.${name}`)", 't("settings." + name)']) {
    const code = source(`t("product"); t("settings.label"); ${call};`);
    assert.deepEqual(messagesOf([en(english), ar(arabic)], [code]), [
      "A key is built at run time. Name each key whole, in quotes.",
    ]);
  }
});

void test("a file that is not an object of messages is a fault", () => {
  assert.deepEqual(messagesOf([en(english), ar("{ not json")], [uses]), [
    "The file is not valid JSON.",
  ]);
  assert.deepEqual(
    messagesOf([en(english), ar('{ "product": 7, "settings": { "label": "x" } }')], [uses]),
    ['The key "product" holds no text.'],
  );
});
