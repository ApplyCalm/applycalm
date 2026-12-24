// What the card says of each step the agent asks to take in the page (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AskStep } from "@applycalm/harness-bridge/asks";
import { createInstance } from "i18next";
import { fileName, stepSentence } from "../../../src/renderer/workspace/approval-step.ts";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };

const wordsOf = createInstance();
await wordsOf.init({
  resources: { en: { app: en }, ar: { app: ar } },
  defaultNS: "app",
  interpolation: { escapeValue: false },
});

const step = (does: AskStep["does"], value?: string): AskStep => ({
  does,
  field: "<value>",
  about: [],
  ...(value === undefined ? {} : { value }),
});

/** The sentence with its field and its value written in, as the card draws them. */
const said = (language: "en" | "ar", asked: AskStep) =>
  stepSentence(wordsOf.getFixedT(language), asked)
    .map((part) => (part.is === "words" ? part.text : `[${part.is}]`))
    .join("");

void test("each kind of step has its own sentence, with its field and its value apart", () => {
  const steps = [
    step("type", "sam@example.com"),
    step("type", "Dear team,\nHello"),
    step("type", "a".repeat(81)),
    step("type", ""),
    step("choose", "Germany"),
    step("choose", ""),
    step("tick"),
    step("untick"),
    step("attach", "/files/cv.pdf"),
    step("pressButton"),
    step("pressKey", "Tab"),
  ];
  assert.deepEqual(
    steps.map((asked) => said("en", asked)),
    [
      "Fill “[field]” with [value]",
      "Fill “[field]” with this text:",
      "Fill “[field]” with this text:",
      "Clear “[field]”",
      "Choose [value] for “[field]”",
      "Clear “[field]”",
      "Tick “[field]”",
      "Untick “[field]”",
      "Attach [value] to “[field]”",
      "Press “[field]”",
      "Press the [value] key in “[field]”",
    ],
  );
  assert.equal(said("ar", step("choose", "Germany")), "اختيار [value] في «[field]»");
});

void test("only a name the page gives stands in quotation marks", () => {
  const nameless: AskStep = { does: "type", about: [], value: "Mira" };
  assert.deepEqual(
    [said("en", nameless), said("ar", nameless), said("ar", step("choose", "Germany"))],
    ["Fill [field] with [value]", "كتابة [value] في [field]", "اختيار [value] في «[field]»"],
  );
});

void test("a choice of an option with no words names its value, and clears only with none", () => {
  // As askedStep gives it: the option's words, else its value.
  assert.deepEqual(
    (["en", "ar"] as const).map((language) => [
      said(language, step("choose", "yes")),
      said(language, step("choose", "")),
    ]),
    [
      ["Choose [value] for “[field]”", "Clear “[field]”"],
      ["اختيار [value] في «[field]»", "مسح ما في «[field]»"],
    ],
  );
});

void test("a file goes by its name, on either kind of system", () => {
  assert.deepEqual(["/files/cv.pdf", "C:\\files\\cv.pdf", "cv.pdf"].map(fileName), [
    "cv.pdf",
    "cv.pdf",
    "cv.pdf",
  ]);
});
