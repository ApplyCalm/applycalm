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
