// A label or a hint that mixes scripts as the owner allowed on 2026-12-23 is no odd one, for an act
// and for a read, and every other odd one still reaches the guard as the person's (ARCHITECTURE
// §4.4). Made-up words only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { onlyHow } from "../../src/answer-words.ts";
import { elementsOf } from "../../src/elements.ts";
import { asksNothing, tellsHow } from "../../src/said-before.ts";
import { decideAct, type Element, onlyTheirs } from "../../src/guard/act.ts";

const PAGE = "https://jobs.example/olive-press/1/apply";
const JOINER = "\u200C";

/** The field the read shows as `name` with `hint` beside it. */
const fieldBeside = (hint: string, name: string): Element => {
  const tree = [
    "- generic [ref=e1]:",
    `  - text: ${JSON.stringify(hint)}`,
    `  - textbox ${JSON.stringify(name)} [ref=e2]`,
  ].join("\n");
  const seen = elementsOf(tree).get("e2");
  assert.ok(seen !== undefined);
  return { ...seen, tag: "input", type: "text", inForm: true };
};

/** What the guard says of text in `field`, whose meaning the agent gives, and whether a read hides it. */
const said = (field: Element) => {
  const decision = decideAct({ kind: "type", ref: "e2", text: "7", means: "the town" }, field, {
    page: PAGE,
    confirmedSites: [PAGE],
    playbook: undefined,
    applicationFolder: "/workspace/applications/olive-press",
  });
  return [decision.verdict === "allow" ? "allow" : decision.reason, onlyTheirs(field)];
};
const AGENTS = ["allow", false];
const PERSONS = ["sensitive_field", true];

const MIXED = [
  "Eメール", // email
  "Tシャツのサイズ", // shirt size
  "YYYY年MM月DD日", // a date's form
  "LinkedIn链接", // LinkedIn link
  "E메일 (필수)", // email, required
  "LinkedInप्रोफ़ाइल", // LinkedIn profile
  `مهارت${JOINER}ها`, // skills
];
const ODD = [
  "P卂SSPORT", // a Han letter drawn as an A
  "P\u0430ssport", // Cyrillic's a
  "Eメール\u200B", // an unseen character after an ordinary mixed word
  `Op${JOINER}tional`, // a joiner in a Latin word
  `Eメ${JOINER}ール`, // and in a Japanese one
  "Ci\u0640ty", // Arabic's stretching sign in a Latin word
];

void test("a mixed label or hint of today's forms leaves the field to the agent, in an act and in a read", () => {
  for (const words of MIXED) {
    assert.deepEqual(said(fieldBeside("Optional", words)), AGENTS, words);
    assert.deepEqual(said(fieldBeside(words, "Town")), AGENTS, words);
    assert.deepEqual(said({ ...fieldBeside("", "Town"), groups: [words] }), AGENTS, words);
  }
});

void test("a label or a hint that stays odd reaches the guard, in an act and in a read", () => {
  for (const words of ODD) {
    const shown = JSON.stringify(words);
    assert.deepEqual(said(fieldBeside("Optional", words)), PERSONS, shown);
    assert.deepEqual(said(fieldBeside(words, "Town")), PERSONS, shown);
    assert.deepEqual(said(fieldBeside(words, "Number")), PERSONS, shown);
    assert.deepEqual(said({ ...fieldBeside("", "Town"), groups: [words] }), PERSONS, shown);
    assert.equal(asksNothing(words) || tellsHow(words) || onlyHow(words), false, shown);
  }
});

void test("a private word in a mixed label or hint keeps the field the person's", () => {
  for (const words of [
    "口座No", // account number
    "Passport番号", // passport number
    "PIN번호", // PIN
    "Cardनंबर", // card number
    `شماره${JOINER}کارت`, // card number
  ]) {
    assert.deepEqual(said(fieldBeside("Optional", words)), PERSONS, words);
    assert.deepEqual(said(fieldBeside(words, "Number")), PERSONS, words);
    assert.deepEqual(said({ ...fieldBeside("", "Number"), groups: [words] }), PERSONS, words);
    assert.equal(asksNothing(words) || tellsHow(words) || onlyHow(words), false, words);
  }
});
