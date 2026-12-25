// Where a control the page hides stands in the agent's read, and how its line reads. A real page
// that hides its controls is read in apps/desktop/tests/e2e/labelled.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import {
  controlLine,
  linesOf,
  placeAt,
  refsIn,
  seenWith,
  twinPlace,
  withControls,
  withoutRefs,
} from "../src/labelled-tree.ts";
import { fieldsOf, hiddenIn } from "../src/values.ts";

const MALE = { ref: "h1", role: "radio", name: "Male", marks: ["checked"] };
const FEMALE = { ref: "h2", role: "radio", name: "Female", marks: [] };
const CV = { ref: "h3", role: "button", name: "Resume* Choose file", marks: ["required"] };

void test("a hidden control reads as Playwright writes one it can see", () => {
  assert.equal(controlLine(MALE), '- radio "Male" [checked] [ref=h1]');
  assert.equal(controlLine(CV), '- button "Resume* Choose file" [required] [ref=h3]');
});

void test("a name with marks of the tree's own is read back as it was", () => {
  for (const name of ['Say "yes": it\'s #1', "- radio [ref=e9]", "{all} `of` it", "ذكر: نعم"]) {
    const read = elementsOf(controlLine({ ...FEMALE, name }));
    assert.deepEqual([...read], [["h2", { role: "radio", name }]]);
  }
});

void test("a choice stands inside the label that is drawn for it, before the label's words", () => {
  const tree = `- generic [ref=e1]:
  - generic [ref=e2]: Gender *
  - generic [ref=e3] [cursor=pointer]: Male
  - generic [ref=e4]:
    - generic [ref=e5]: Female
  - textbox "Name" [ref=e6]`;
  assert.equal(
    withControls(tree, [
      { control: MALE, place: { line: 2, how: "first" } },
      { control: FEMALE, place: { line: 3, how: "first" } },
    ]),
    `- generic [ref=e1]:
  - generic [ref=e2]: Gender *
  - generic [ref=e3] [cursor=pointer]:
    - radio "Male" [checked] [ref=h1]
    - text: Male
  - generic [ref=e4]:
    - radio "Female" [ref=h2]
    - generic [ref=e5]: Female
  - textbox "Name" [ref=e6]`,
  );
});

void test("choices whose labels have no line of their own stand after the words that show them", () => {
  const tree = `- generic [ref=e1]:
  - generic [ref=e2]: Gender Male Female
  - textbox "Name" [ref=e3]`;
  assert.equal(
    withControls(tree, [
      { control: MALE, place: { line: 1, how: "last" } },
      { control: FEMALE, place: { line: 1, how: "last" } },
    ]),
    `- generic [ref=e1]:
  - generic [ref=e2]:
    - text: Gender Male Female
    - radio "Male" [checked] [ref=h1]
    - radio "Female" [ref=h2]
  - textbox "Name" [ref=e3]`,
  );
});

void test("a file field stands after the link that opens it, with all the link holds", () => {
  const tree = `- generic [ref=e1]:
  - link "Upload CV" [ref=e2] [cursor=pointer]:
    - /url: "#"
    - text: Upload CV
  - link "Paste CV" [ref=e3]`;
  assert.equal(
    withControls(tree, [{ control: CV, place: { line: 1, how: "after" } }]),
    `- generic [ref=e1]:
  - link "Upload CV" [ref=e2] [cursor=pointer]:
    - /url: "#"
    - text: Upload CV
  - button "Resume* Choose file" [required] [ref=h3]
  - link "Paste CV" [ref=e3]`,
  );
});

void test("a control the read showed with no ref takes that line's place", () => {
  const tree = `- generic [ref=e1]:
  - button "Choose File*" [ref=e2]
  - button "file-input"`;
  assert.equal(
    withControls(tree, [{ control: CV, place: { line: 2, how: "instead" } }]),
    `- generic [ref=e1]:
  - button "Choose File*" [ref=e2]
  - button "Resume* Choose file" [required] [ref=h3]`,
  );
});

void test("a choice inside a named group carries the group's name", () => {
  const tree = `- group "Gender" [ref=e1]:
  - generic [ref=e2]: Male`;
  const read = elementsOf(
    withControls(tree, [{ control: MALE, place: { line: 1, how: "first" } }]),
  );
  assert.deepEqual(read.get("h1"), { role: "radio", name: "Male", groups: ["Gender"] });
});

// A question whose two labels Playwright writes as text, a link with its address, and a file field
// the read shows with no ref.
const FORM = `- generic [ref=e1]:
  - group "Gender" [ref=e2]:
    - text: Male
    - text: Female
  - link "Upload CV" [ref=e3]:
    - /url: "#"
  - button "file-input"
  - generic [ref=e4]: Name`;

/** The line of `ref` in `FORM`. */
function lineAt(ref: string) {
  const line = linesOf(FORM).find((each) => each.ref === ref);
  assert.ok(line);
  return line;
}

void test("each line knows where the lines under it end, and which of them have a ref", () => {
  const lines = linesOf(FORM);
  assert.deepEqual(
    lines.map(({ end }) => end),
    [8, 4, 3, 4, 6, 6, 7, 8],
  );
  const refs = (around: string | undefined) =>
    refsIn(lines, around === undefined ? undefined : lineAt(around)).map(({ ref }) => ref);
  assert.deepEqual(refs(undefined), ["e1"]);
  assert.deepEqual(refs("e1"), ["e2", "e3", "e4"]);
  assert.deepEqual(refs("e2"), []);
});

void test("a choice goes inside its label's own line, and a file field after its opener's", () => {
  const lines = linesOf(FORM);
  assert.deepEqual(placeAt(lines, { own: lineAt("e4") }, "radio"), { line: 7, how: "first" });
  assert.deepEqual(placeAt(lines, { own: lineAt("e3") }, "button"), { line: 4, how: "after" });
});

void test("a control whose label has no line of its own goes after the words that stand there", () => {
  const lines = linesOf(FORM);
  const inGroup = { around: lineAt("e2") };
  assert.deepEqual(placeAt(lines, inGroup, "radio"), { line: 3, how: "after" });
  const afterLink = { around: lineAt("e1"), before: lineAt("e3"), after: lineAt("e4") };
  assert.deepEqual(placeAt(lines, afterLink, "button"), { line: 4, how: "after" });
  assert.deepEqual(placeAt(lines, { around: lineAt("e4") }, "radio"), { line: 7, how: "last" });
  assert.deepEqual(placeAt(lines, { around: lineAt("e1") }, "radio"), { line: 0, how: "first" });
});

void test("a line with no ref is a control's own only when as many stand there as the page has", () => {
  const lines = linesOf(FORM);
  const spot = { around: lineAt("e1"), before: lineAt("e3"), after: lineAt("e4") };
  assert.deepEqual(twinPlace(lines, spot, { role: "button", nth: 0, of: 1 }), {
    line: 6,
    how: "instead",
  });
  assert.equal(twinPlace(lines, spot, { role: "button", nth: 0, of: 2 }), undefined);
  assert.equal(twinPlace(lines, spot, { role: "radio", nth: 0, of: 1 }), undefined);
});

void test("a line with no ref that holds others is no input's own", () => {
  const lines = linesOf(`- generic [ref=e1]:
  - checkbox "I agree":
    - link "Terms"
  - generic [ref=e2]: Name`);
  const spot = { around: lines[0], before: undefined, after: lines[3] };
  assert.equal(twinPlace(lines, spot, { role: "checkbox", nth: 0, of: 1 }), undefined);
});

void test("a hidden choice between a question and its field leaves the field its question", () => {
  const tree = `- generic [ref=e1]:
  - generic [ref=e2]: Social Security Number
  - generic [ref=e3]: I have none
  - textbox [ref=e4]`;
  const none = { ...FEMALE, role: "checkbox", name: "I have none" };
  for (const theirs of [new Set<string>(), new Set(["h2"])]) {
    const placed = [{ control: none, place: { line: 2, how: "first" } } as const];
    const read = withControls(tree, withoutRefs(placed, theirs));
    const seen = seenWith(read, tree);
    assert.equal(seen.get("e4")?.beside, "Social Security Number I have none");
    assert.deepEqual([...seen.keys()], [...elementsOf(read).keys()]);
  }
});

void test("a hidden choice between a label and its field leaves it a part of the ID over it", () => {
  const tree = `- heading "Passport" [level=2] [ref=e1]
- generic [ref=e2]: Issued by
- generic [ref=e3]:
  - textbox [ref=e4]`;
  const none = { ...FEMALE, role: "checkbox", name: "I have no number" };
  const read = withControls(tree, [{ control: none, place: { line: 2, how: "first" } }]);
  assert.equal(seenWith(tree, tree).get("e4")?.under, "Passport");
  assert.equal(seenWith(read, tree).get("e4")?.under, "Passport");
});

void test("a frame's own lines are not looked through from the page around it", () => {
  const lines = linesOf(`- generic [ref=e1]:
  - iframe:
    - textbox "Search" [ref=f1e2]
  - generic [ref=e3]: Male`);
  assert.deepEqual(
    refsIn(lines, lines[0]).map(({ ref }) => ref),
    ["e3"],
  );
});

void test("a control of a page that showed nothing yet is all the read holds", () => {
  for (const tree of ["", "\n"]) {
    const lines = linesOf(tree);
    const spot = { around: undefined, before: undefined, after: refsIn(lines, undefined)[0] };
    const read = withControls(tree, [{ control: MALE, place: placeAt(lines, spot, "radio") }]);
    assert.equal(read, '- radio "Male" [checked] [ref=h1]');
  }
});

void test("an empty line between others is no text a control stands after", () => {
  const tree = `- textbox "Name" [ref=e1]

- textbox "City" [ref=e2]`;
  const lines = linesOf(tree);
  const spot = { before: lines[0], after: lines[2] };
  assert.equal(
    withControls(tree, [{ control: MALE, place: placeAt(lines, spot, "radio") }]),
    `- textbox "Name" [ref=e1]
- radio "Male" [checked] [ref=h1]
- textbox "City" [ref=e2]`,
  );
});

// Groups that take no room, which Playwright gives no ref, each with a choice drawn on plain words.
const GROUPED = `- generic [ref=e1]:
  - group "Your age":
    - textbox "Notes" [ref=e2]
    - text: Year
  - group "Passport":
    - text: Number
    - textbox "Street" [ref=e3]
  - text: I can drive
  - group "Your week":
    - group "Monday":
      - text: Morning
    - textbox "Hours" [ref=e4]
  - group "Papers":
    - link "Read more" [ref=e5]
  - textbox "City" [ref=e6]`;

/** The groups a read shows around a choice `before` one ref and `after` another, in `groups`. */
function groupsAt(before: string | undefined, after: string, groups: readonly string[]) {
  const lines = linesOf(GROUPED);
  const at = (ref: string | undefined) =>
    lines.find((each) => ref !== undefined && each.ref === ref);
  const spot = { around: at("e1"), before: at(before), after: at(after), groups };
  const read = withControls(GROUPED, [{ control: FEMALE, place: placeAt(lines, spot, "radio") }]);
  return elementsOf(read).get("h2")?.groups;
}

void test("a choice stands in the group its page has it in, though the group has no ref", () => {
  assert.deepEqual(groupsAt("e2", "e3", ["Your age"]), ["Your age"]);
  assert.deepEqual(groupsAt("e2", "e3", ["Passport"]), ["Passport"]);
  assert.deepEqual(groupsAt("e3", "e4", ["Your week", "Monday"]), ["Your week", "Monday"]);
  // The words of a group may be read otherwise than Playwright does, so spaces count for nothing.
  assert.deepEqual(groupsAt("e2", "e3", [" Your\n age "]), ["Your age"]);
});

void test("a choice that is the person's has no ref, and the read does not say it is on", () => {
  const tree = `- group "Bank" [ref=e1]:
  - generic [ref=e2]: Chase`;
  const chase = { control: { ...MALE, name: "Chase" }, place: { line: 1, how: "first" } } as const;
  const read = withControls(tree, withoutRefs([chase], new Set(["h1"])));
  const theirs = fieldsOf(read).filter(({ ref }) => ref === undefined);
  assert.equal(
    hiddenIn(read, theirs),
    `- group "Bank" [ref=e1]:
  - generic [ref=e2]:
    - radio "Chase"
    - text: Chase`,
  );
  // Another's keeps both.
  assert.match(withControls(tree, withoutRefs([chase], new Set(["h2"]))), /\[checked\] \[ref=h1\]/);
});

void test("a choice of no group stands in none", () => {
  assert.equal(groupsAt("e3", "e4", []), undefined);
  assert.equal(groupsAt("e5", "e6", []), undefined);
  assert.equal(groupsAt("e5", "e6", ["A group the read does not show"]), undefined);
});
