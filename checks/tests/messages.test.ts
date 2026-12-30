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

const profile = (language: string, text: string): TextFile => ({
  path: `apps/desktop/locales/${language}/profile.json`,
  text,
});

void test("an English namespace that another language has no file for is a fault", () => {
  const files = [en(english), ar(arabic), profile("en", '{ "title": "Profile" }')];
  const code = source('t("product"); t("settings.label"); t("profile:title");');
  assert.deepEqual(messagesOf(files, [code]), [
    'The language "ar" has no file for the namespace "profile".',
  ]);
});

void test("an app with English alone is a fault, because Arabic ships from the first version", () => {
  assert.deepEqual(messagesOf([en(english)], [uses]), [
    'The language "ar" has no file for the namespace "app".',
  ]);
});

void test("a file whose top level is not an object is a fault", () => {
  assert.deepEqual(messagesOf([en(english), ar('"اللغة"')], [uses]), [
    "The file holds no object of messages.",
  ]);
});

const withEmpty = (text: string) => text.replace(/ }$/, ', "later": {} }');

void test("an empty object in place of a message is a fault", () => {
  const code = source('t("product"); t("settings.label"); t("later");');
  assert.deepEqual(messagesOf([en(withEmpty(english)), ar(withEmpty(arabic))], [code]), [
    'The key "later" holds no text.',
    'The key "later" holds no text.',
  ]);
});

void test("a call written in a comment is not a call", () => {
  const code = source('t("product"); t("settings.label"); // t(key) t("fake")\n/* t(name) */');
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [code]), []);
});

void test("a call written t?.( or t ( is still a call", () => {
  const spaced = source('t ("product"); t?.("settings.label");');
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [spaced]), []);
  const built = source('t("product"); t("settings.label"); t?.(key);');
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [built]), [
    "A key is built at run time. Name each key whole, in quotes.",
  ]);
});

const plurals = (forms: readonly string[]): string =>
  JSON.stringify({ list: Object.fromEntries(forms.map((form) => [`jobs_${form}`, "{{count}}"])) });
const ENGLISH_FORMS = ["one", "other"];
const ARABIC_FORMS = ["zero", "one", "two", "few", "many", "other"];
const usesJobs = source('t("list.jobs", { count })');

void test("a message with a count has each language's own plural forms, and the code names it once", () => {
  const messages = [en(plurals(ENGLISH_FORMS)), ar(plurals(ARABIC_FORMS))];
  assert.deepEqual(messagesOf(messages, [usesJobs]), []);
});

void test("a call that names a plural message gives its count", () => {
  const messages = [en(plurals(ENGLISH_FORMS)), ar(plurals(ARABIC_FORMS))];
  const fault = 'The message "list.jobs" is plural, and a call of it gives no count.';
  assert.deepEqual(messagesOf(messages, [source('t("list.jobs");')]), [fault]);
  const other = source('t("list.jobs", { name: f(a) }); t("list.jobs", { count: 1 });');
  assert.deepEqual(messagesOf(messages, [other]), [fault]);
  const long = source('t("list.jobs", { name: f(a), count: rows.length })');
  assert.deepEqual(messagesOf(messages, [long]), []);
});

void test("a plural form a language lacks, or has no use for, is a fault", () => {
  const few = [en(plurals(ENGLISH_FORMS)), ar(plurals(ENGLISH_FORMS))];
  assert.deepEqual(messagesOf(few, [usesJobs]), [
    'The message "list.jobs" lacks the plural forms zero, two, few, many.',
  ]);
  const many = [en(plurals(["one", "two", "other"])), ar(plurals(ARABIC_FORMS))];
  assert.deepEqual(messagesOf(many, [usesJobs]), [
    'The message "list.jobs" has the plural form two, which "en" does not use.',
  ]);
});

void test("a plural message a language lacks, or no code uses, is one fault", () => {
  const messages = [en(plurals(ENGLISH_FORMS)), ar('{ "other": "x" }')];
  assert.deepEqual(messagesOf(messages, []), [
    'The key "list.jobs" is missing.',
    'The key "other" is not in the English file.',
    'No code uses the key "list.jobs".',
  ]);
});

void test("a message is plain or plural, not both", () => {
  const both = '{ "jobs": "Jobs", "jobs_one": "{{count}} job", "jobs_other": "{{count}} jobs" }';
  const found = messagesOf([en(both)], [source('t("jobs");')]);
  assert.equal(found[0], 'The key "jobs" is a plain message and a plural one.');
});

void test("a message is plural in every language or in none", () => {
  const plain = '{ "list": { "jobs": "x" } }';
  const inArabic = messagesOf([en(plain), ar(plurals(ARABIC_FORMS))], [source('t("list.jobs");')]);
  assert.deepEqual(inArabic, ['The key "list.jobs" is plain in English and plural here.']);
  const inEnglish = messagesOf([en(plurals(ENGLISH_FORMS)), ar(plain)], [usesJobs]);
  assert.deepEqual(inEnglish, ['The key "list.jobs" is plural in English and plain here.']);
});

void test("the count is a property of the options the call itself writes", () => {
  const messages = [en(plurals(ENGLISH_FORMS)), ar(plurals(ARABIC_FORMS))];
  const none = 'The message "list.jobs" is plural, and a call of it gives no count.';
  for (const options of [
    '{ context: "count" }',
    "{ name: say({ count }) }",
    "{ count2: 1 }",
    "{ label: item.count }",
    '{ label: "count" }',
  ])
    assert.deepEqual(
      messagesOf(messages, [source(`t("list.jobs", ${options});`)]),
      [none],
      options,
    );
  for (const options of [
    "{ count }",
    '{ name: ")", count: f(1) }',
    "{ ...rest, count: n }",
    '{ label: "a)", count }',
    '{ "count": 2 }',
  ])
    assert.deepEqual(messagesOf(messages, [source(`t("list.jobs", ${options});`)]), [], options);
  assert.deepEqual(messagesOf(messages, [source('t("list.jobs", options);')]), [
    'The message "list.jobs" is plural, and a call of it must pass { count } directly.',
  ]);
});

void test("the marks of a comment inside a string hide no call", () => {
  const code = `t("product"); t("settings.label");\nconst accept = "*/*";\nt(key);\n/** Doc. */`;
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [source(code)]), [
    "A key is built at run time. Name each key whole, in quotes.",
  ]);
});

void test("a call a string only writes is none, and one in a template's ${…} is", () => {
  const written = source(`t("settings.label"); const a = 't("product")'; const b = "t(key)";`);
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [written]), [
    'No code uses the key "product".',
  ]);
  const held = source('t("settings.label"); const a = `${t("product")}`;');
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [held]), []);
});

void test("an app that asks for a message and has no file of them is a fault", () => {
  const phone: TextFile = { path: "apps/mobile/src/App.tsx", text: 't("missing");' };
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [uses, phone]), [
    'The code uses the key "missing", which the English file lacks.',
  ]);
  assert.deepEqual(messagesOf([en(english), ar(arabic)], [uses, { ...phone, text: "" }]), []);
});
