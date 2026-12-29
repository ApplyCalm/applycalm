// A field with an odd character in the words around it is the person's, also when those words only
// tell how to answer (Question 74; ARCHITECTURE §4.4). Made-up words only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPart, onlyHow, saysChoose } from "../../src/answer-words.ts";
import { elementsOf } from "../../src/elements.ts";
import { asksNothing, tellsHow } from "../../src/said-before.ts";
import { type Act, decideAct, type Element, onlyTheirs } from "../../src/guard/act.ts";
import { aroundIn } from "../../src/question.ts";

const PAGE = "https://jobs.example/olive-press/1/apply";
const ODD = [0x200b, 0x200e, 0x200f, 0x2060, 0x2066, 0x00ad, 0x034f, 0xfe0f, 0xfeff].map((code) =>
  String.fromCodePoint(code),
);
const HINTS = ["Optional", "Obligatoire", "Bitte wählen", "اختياري", "必須", "Select"];
// The character at the end, at the start and inside a hint.
const oddHints = HINTS.flatMap((hint) =>
  ODD.flatMap((odd) => [
    `${hint}${odd}`,
    `${odd}${hint}`,
    `${hint.slice(0, 1)}${odd}${hint.slice(1)}`,
  ]),
);

const verdictOf = (act: Act, element: Element) => {
  const decision = decideAct(act, element, {
    page: PAGE,
    confirmedSites: [PAGE],
    playbook: undefined,
    applicationFolder: "/workspace/applications/olive-press",
  });
  return decision.verdict === "allow" ? "allow" : decision.reason;
};

const fieldBeside = (hint: string, name: string): Element => {
  const tree = [
    "- generic [ref=e1]:",
    `  - text: ${JSON.stringify(hint)}`,
    `  - textbox ${name === "" ? "" : `"${name}" `}[ref=e2]`,
  ].join("\n");
  const seen = elementsOf(tree).get("e2");
  assert.ok(seen !== undefined);
  return { ...seen, tag: "input", type: "text", inForm: true };
};

void test("a field beside a hint with an odd character is the person's, for an act and for a read", () => {
  for (const hint of oddHints)
    for (const name of ["City", "", "Number"]) {
      const element = fieldBeside(hint, name);
      const words = `${JSON.stringify(hint)} ${name}`;
      assert.equal(
        verdictOf({ kind: "type", ref: "e2", text: "7" }, element),
        "sensitive_field",
        words,
      );
      assert.equal(onlyTheirs(element), true, words);
    }
  for (const hint of HINTS) {
    const element = fieldBeside(hint, "City");
    assert.equal(verdictOf({ kind: "type", ref: "e2", text: "7" }, element), "allow", hint);
    assert.equal(onlyTheirs(element), false, hint);
  }
});

void test("an answer button whose question has a hint with an odd character is the person's", () => {
  const seen = { role: "button", name: "Yes" };
  const act: Act = { kind: "check", ref: "e1", checked: true };
  const asked = (hint: string) => {
    const levels = [
      { before: [], after: [[{ button: true, alike: true }]], named: "" },
      { before: [["Can you start in June?"], [hint]], after: [], named: "" },
    ];
    const around = aroundIn({ levels, whole: true }, seen);
    assert.ok(around !== "unread");
    const drawn = { tag: "button", type: "button", inForm: true, showsAnswer: true };
    return verdictOf(act, { ...seen, ...drawn, beside: around.words });
  };
  for (const hint of oddHints) assert.equal(asked(hint), "sensitive_field", JSON.stringify(hint));
  for (const hint of HINTS) assert.equal(asked(hint), "allow", hint);
});

void test("words with an odd character never count as asking nothing or as telling how", () => {
  const parts = ODD.flatMap((odd) => [`Monat${odd}`, `${odd}年`, `Day${odd}`, `(op${odd}tional)`]);
  for (const words of [...oddHints, ...parts]) {
    assert.equal(asksNothing(words), false, JSON.stringify(words));
    assert.equal(tellsHow(words), false, JSON.stringify(words));
    assert.equal(onlyHow(words) || isPart(words), false, JSON.stringify(words));
  }
  for (const odd of ODD) assert.equal(saysChoose(`Bitte wählen Sie Ihr Jahr${odd}`), false);
});
