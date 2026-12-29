// Marks a page draws between the parts of an answer, such as the long Arabic stroke, ask nothing, so
// the question over them reaches the guard (elements.ts, question.ts). Made-up words only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../../src/elements.ts";
import { asksNothing } from "../../src/said-before.ts";
import { type Act, decideAct, type Element } from "../../src/guard/act.ts";
import { aroundIn } from "../../src/question.ts";

const PAGE = "https://jobs.example/olive-press/1/apply";
const MARKS = ["ـ", "ــ", "ـ ـ", "*", "✱", "-", "/", "\u064E", "\u200F", "\u200Fـ"];
const verdictOf = (act: Act, element: Element) => {
  const decision = decideAct(act, element, {
    page: PAGE,
    confirmedSites: [PAGE],
    playbook: undefined,
    applicationFolder: "/workspace/applications/olive-press",
  });
  return decision.verdict === "allow" ? "allow" : decision.reason;
};

void test("a mark between the day, the month and the year hides no date of birth", () => {
  const names = [
    ["يوم", "شهر", "سنة"],
    ["", "", ""],
  ];
  for (const parts of names)
    for (const mark of MARKS) {
      const fields = parts.flatMap((part, at) => [
        `  - textbox ${part === "" ? "" : `"${part}" `}[ref=d${at}]`,
        `  - text: ${JSON.stringify(mark)}`,
      ]);
      const tree = ["- text: تاريخ الميلاد", "- generic [ref=e1]:", ...fields].join("\n");
      for (const ref of ["d0", "d1", "d2"]) {
        const seen = elementsOf(tree).get(ref);
        assert.ok(seen !== undefined, ref);
        const act: Act = { kind: "type", ref, text: "7" };
        const element = { ...seen, tag: "input", type: "text", inForm: true };
        assert.equal(verdictOf(act, element), "sensitive_field", `${parts.join()} ${mark} ${ref}`);
      }
    }
});

void test("a mark between answer buttons hides no private question over them", () => {
  const button = { button: true, alike: true };
  for (const mark of MARKS) {
    const levels = [
      { before: [[mark], [button], [mark], [button]], after: [], named: "" },
      { before: [["شهر الميلاد"]], after: [], named: "" },
    ];
    const seen = { role: "button", name: "يناير" };
    const around = aroundIn({ levels, whole: true }, seen);
    assert.ok(around !== "unread", mark);
    const element = { ...seen, tag: "button", type: "button", inForm: true, showsAnswer: true };
    const act: Act = { kind: "check", ref: "e1", checked: true };
    assert.equal(
      verdictOf(act, { ...element, beside: around.words }),
      "sensitive_field",
      JSON.stringify(mark),
    );
  }
});

void test("a mark at or inside a part of a date leaves it a part", () => {
  // A mark of direction is odd, so words with one are never left out (act-odd-hints.test.ts).
  for (const mark of MARKS.filter((one) => !one.includes("\u200F")))
    for (const words of [`${mark}شهر`, `شهر${mark}`, `شـهر ${mark} سنة`, `Day ${mark}`, mark])
      assert.equal(asksNothing(words), true, JSON.stringify(words));
});
