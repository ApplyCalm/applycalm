// The words of a card that asks about steps in the page, and the line it leaves (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { HarnessAsk } from "@applycalm/harness-bridge/asks";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { localeOf } from "../../../src/renderer/format.ts";
import {
  approvalLine,
  approvalNote,
  approvalTitle,
  approvalWords,
} from "../../../src/renderer/workspace/approval-words.ts";

const wordsOf = createInstance();
await wordsOf.init({
  resources: { en: { app: en }, ar: { app: ar } },
  defaultNS: "app",
  interpolation: { escapeValue: false },
});

const steps = (number: number): HarnessAsk => ({
  kind: "steps",
  steps: Array.from({ length: number }, () => ({ does: "pressButton", about: [] }) as const),
});

void test("a card of several steps says how many it asks about", () => {
  const english = wordsOf.getFixedT("en");
  assert.deepEqual(
    [1, 2, 12].map((number) => approvalTitle(english, steps(number), "en")),
    [
      "The agent wants to do this in the page",
      "The agent wants to take these steps in the page (2)",
      "The agent wants to take these steps in the page (12)",
    ],
  );
  const arabic = wordsOf.getFixedT("ar");
  const digits = localeOf("ar", "arab");
  assert.deepEqual(
    [2, 3, 11].map((number) => approvalTitle(arabic, steps(number), digits)),
    ["٢", "٣", "١١"].map((number) => `يريد الوكيل تنفيذ هذه الخطوات في الصفحة (${number})`),
  );
});

void test("a card says what its tool's request alone does not show", () => {
  const review = { kind: "server", server: "Kiro", builtIn: true, message: "" } as const;
  const notes = (language: "en" | "ar") =>
    [
      review,
      { ...review, lasts: true } as const,
      { ...review, note: "undoesTurn" } as const,
      { ...review, note: "inputUnsaid" } as const,
    ].map((ask) => approvalNote(wordsOf.getFixedT(language), ask));
  assert.deepEqual(notes("en"), [
    undefined,
    en.approval.skillLasts,
    "If you don’t allow it, Kiro restores the files it edited to how they were. That also undoes the changes you allowed, and any you made to those files since. What its commands did stays.",
    "ApplyCalm was not told what this tool gets, so this card can’t show it.",
  ]);
  assert.deepEqual(notes("ar"), [
    undefined,
    ar.approval.skillLasts,
    "إذا لم تسمح، فسيعيد Kiro الملفات التي عدّلها إلى ما كانت عليه. ويلغي ذلك أيضًا التغييرات التي سمحت بها، وما غيّرته أنت في هذه الملفات منذ ذلك الحين. أما ما نفّذته أوامره فيبقى كما هو.",
    "لم يُبلَّغ ApplyCalm بما ستحصل عليه هذه الأداة، لذلك لا تعرضه هذه البطاقة.",
  ]);
});

void test("after a no to a step, the line says that nothing changed and what to do next", () => {
  const over = { kind: "approval", at: new Date(0), number: 1, answer: "refused" } as const;
  const outcomes = (language: "en" | "ar") =>
    (["steps", "command"] as const).map(
      (asks) => approvalLine(wordsOf.getFixedT(language), { ...over, asks }).outcome,
    );
  assert.deepEqual(outcomes("en"), [
    "You did not allow it, so nothing changed. Write to the agent if you want something else.",
    "You did not allow it",
  ]);
  assert.deepEqual(outcomes("ar"), [
    "لم تسمح بذلك، فلم يتغيّر شيء. اكتب إلى الوكيل إن أردت شيئًا آخر.",
    "لم تسمح بذلك",
  ]);
});

void test("a proposed application's card and the line it leaves say what the person decides", () => {
  const ask = { kind: "application", company: "Harbor Grid", role: "Designer" } as const;
  const over = { kind: "approval", at: new Date(0), number: 1, asks: "application" } as const;
  const said = (language: "en" | "ar") => {
    const t = wordsOf.getFixedT(language);
    const outcomes = (["allowed", "refused", "unanswered", "overtaken"] as const).map(
      (answer) => approvalLine(t, { ...over, answer }).outcome,
    );
    return [approvalTitle(t, ask, language), ...outcomes];
  };
  assert.deepEqual(said("en"), [
    "The agent suggests this job",
    "You added it",
    "You did not add it",
    "Not answered, so it was not added",
    "You said yes, but ApplyCalm could not add it",
  ]);
  assert.deepEqual(said("ar"), [
    "يقترح الوكيل طلبًا جديدًا",
    "أضفته",
    "لم تضفه",
    "لم تكن هناك إجابة، فلم يُضف",
    "وافقت، لكن تعذّرت إضافته في ApplyCalm",
  ]);
});

void test("the line of a suggestion that is over names its job, where that is still known", () => {
  const t = wordsOf.getFixedT("en");
  const over = { kind: "approval", at: new Date(0), number: 1, asks: "application" } as const;
  const job = { company: "Harbor Grid", role: "Designer" };
  const words = (item: Parameters<typeof approvalWords>[1]) =>
    approvalWords(t, item, "en").replaceAll(/\p{Cf}/gu, "");
  assert.deepEqual(
    [
      words({ ...over, answer: "refused", job }),
      words({ ...over, answer: "allowed", added: { id: 9, ...job } }),
      words({ ...over, answer: "allowed" }),
    ],
    [
      "The agent suggested a new application: Designer at Harbor Grid. You did not add it",
      "The agent suggested a new application: Designer at Harbor Grid. You added it",
      "The agent suggested a new application. You added it",
    ],
  );
});

void test("a message for another application says what a yes sends, and names where it went", () => {
  const ask = {
    kind: "message",
    to: 9,
    company: "Harbor Grid",
    role: "Designer",
    text: "The notice period is two months now.",
  } as const;
  const over = { kind: "approval", at: new Date(0), number: 1, asks: "message" } as const;
  const to = { id: 9, company: "Harbor Grid", role: "Designer" };
  const said = (language: "en" | "ar") => {
    const t = wordsOf.getFixedT(language);
    const lines = (["allowed", "refused", "unanswered", "overtaken"] as const).map((answer) =>
      approvalWords(t, { ...over, answer, to }, language).replaceAll(/\p{Cf}/gu, ""),
    );
    return [approvalTitle(t, ask, language), ...lines, approvalWords(t, over, language)];
  };
  assert.deepEqual(said("en"), [
    "The agent wants to write to the agent of another application",
    "The agent wrote a message for: Designer at Harbor Grid. You sent it",
    "The agent wrote a message for: Designer at Harbor Grid. You did not send it",
    "The agent wrote a message for: Designer at Harbor Grid. Not answered, so it was not sent",
    "The agent wrote a message for: Designer at Harbor Grid. You said yes, but ApplyCalm could not send it",
    "The agent wrote a message for another application",
  ]);
  assert.deepEqual(said("ar"), [
    "يريد الوكيل أن يكتب إلى وكيل طلب آخر",
    "كتب الوكيل رسالة إلى: Designer لدى Harbor Grid. أرسلتها",
    "كتب الوكيل رسالة إلى: Designer لدى Harbor Grid. لم ترسلها",
    "كتب الوكيل رسالة إلى: Designer لدى Harbor Grid. لم تكن هناك إجابة، فلم تُرسل",
    "كتب الوكيل رسالة إلى: Designer لدى Harbor Grid. وافقت، لكن تعذّر إرسالها في ApplyCalm",
    "كتب الوكيل رسالة إلى طلب آخر",
  ]);
});
