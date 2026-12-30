import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import {
  besideKind,
  followUpWords,
  noticeWords,
  severalWords,
} from "../../src/main/notice-words.ts";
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

void test("several that wait say their number in the digits the person chose, and name none", async () => {
  for (const [choices, many, words] of [
    [{ language: "en" }, 3, "3 applications need you. Your turn shows what each one needs."],
    [{ language: "ar" }, 2, "طلبان بانتظارك. تجد في «دورك» ما يحتاجه كل طلب."],
    [{ language: "ar", digits: "arab" }, 12, "١٢ طلبًا بانتظارك. تجد في «دورك» ما يحتاجه كل طلب."],
  ] as const) {
    const { t } = await startMainI18n(choices.language);
    const { title, body } = severalWords(t, many, { appearance: "system", ...choices });
    assert.equal(`${title}. ${body}`, words);
  }
});

void test("a helper that waits for a yes is told of in words of its own", async () => {
  const named = { role: "Tool Library Coordinator", company: "Lantern Repairs" };
  for (const language of ["en", "ar"] as const) {
    const { t } = await startMainI18n(language);
    const { title } = noticeWords(t, { kind: "helper" }, named);
    assert.doesNotMatch(title, /notice\./u);
    assert.notEqual(title, noticeWords(t, { kind: "agent" }, named).title);
  }
});

void test("a form whose page closed with the app is to be filled again", async () => {
  const named = { role: "Tool Library Coordinator", company: "Lantern Repairs" };
  const { t } = await startMainI18n("en");
  const words = (gone: "refill" | "site") => noticeWords(t, { kind: "form", gone }, named).title;
  assert.equal(words("refill"), "Fill the form again");
  assert.equal(words("site"), "Confirm the form’s site again");
  assert.equal(noticeWords(t, { kind: "form" }, named).title, "The form needs you");
});

void test("a job board's site or a frame's is not called the employer's", async () => {
  for (const [language, own, other] of [
    ["en", "Confirm the employer's site", "Confirm the site"],
    ["ar", "أكّد موقع جهة العمل", "أكّد الموقع"],
  ] as const) {
    const { t } = await startMainI18n(language);
    const title = (waits: { otherSite?: true }) =>
      noticeWords(t, { kind: "site", ...waits }, { role: null, company: null }).title;
    assert.deepEqual([title({}), title({ otherSite: true })], [own, other]);
  }
});

void test("a new application the agent suggests is told of as no permission", async () => {
  for (const [language, permission, suggestion] of [
    ["en", "The agent needs your permission to go on", "The agent suggests a new application"],
    ["ar", "الوكيل بحاجة إلى إذنك ليتابع", "يقترح الوكيل طلبًا جديدًا"],
  ] as const) {
    const { t } = await startMainI18n(language);
    const title = (waits: { suggestion?: true }) =>
      noticeWords(t, { kind: "approval", ...waits }, { role: null, company: null }).title;
    assert.deepEqual([title({}), title({ suggestion: true })], [permission, suggestion]);
  }
});

void test("a copy the agent suggests, and a CV for the original, are each told of as that", async () => {
  for (const [language, copy, cvBack] of [
    [
      "en",
      "The agent suggests a copy to try another CV",
      "The agent suggests using a copy’s CV in the original application",
    ],
    ["ar", "يقترح الوكيل نسخة لتجربة سيرة أخرى", "يقترح الوكيل استخدام سيرة النسخة في الطلب الأصلي"],
  ] as const) {
    const { t } = await startMainI18n(language);
    const title = (ofCopy: "copy" | "cvBack") => {
      const waits = { kind: "approval", ...besideKind({ suggestion: true, ofCopy }) } as const;
      return noticeWords(t, waits, { role: null, company: null }).title;
    };
    assert.deepEqual([title("copy"), title("cvBack")], [copy, cvBack]);
  }
});

void test("a message the agent wants to send another application is told of as that", async () => {
  for (const [language, words] of [
    ["en", "The agent wants to write to the agent of another application"],
    ["ar", "يريد الوكيل أن يكتب إلى وكيل طلب آخر"],
  ] as const) {
    const { t } = await startMainI18n(language);
    const waits = { kind: "approval", ...besideKind({ suggestion: true, toSend: true }) } as const;
    assert.equal(noticeWords(t, waits, { role: null, company: null }).title, words);
  }
});
