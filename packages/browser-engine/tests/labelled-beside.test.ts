// Which words of a block belong to which of the boxes it holds. What a page shows of them is read
// in apps/desktop/tests/e2e/drawn-boxes.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Items, sortedOnPage } from "../src/labelled-beside.ts";

type Item = ReturnType<Items>[number][number];

const box = (input: string): Item => ({
  node: input,
  input,
  kind: "checkbox",
  said: "",
});
const radio = (input: string): Item => ({ ...box(input), kind: "radio" });
const words = (said: string, tag = "div"): Item => ({ node: said, kind: `${tag} words`, said });
const square = (node: string): Item => ({ node, kind: "i", said: "" });

/** Each choice of `run` with the nodes that are its own. */
const sorted = (...run: Item[]) =>
  sortedOnPage()(run).map(({ input, nodes }) => [input, nodes.map(({ node }) => node)]);

void test("the words after each box are its own, and so are those before each", () => {
  assert.deepEqual(sorted(box("a"), words("One"), box("b"), words("Two")), [
    ["a", ["One"]],
    ["b", ["Two"]],
  ]);
  assert.deepEqual(sorted(words("One"), box("a"), words("Two"), box("b")), [
    ["a", ["One"]],
    ["b", ["Two"]],
  ]);
});

void test("a square between a box and its words goes with them", () => {
  assert.deepEqual(
    sorted(box("a"), square("s1"), words("One"), box("b"), square("s2"), words("Two")),
    [
      ["a", ["s1", "One"]],
      ["b", ["s2", "Two"]],
    ],
  );
});

void test("a question over the boxes and a note under them are no box's own", () => {
  const ends = [words("Which days?", "p"), words("Choose one or more", "small")] as const;
  assert.deepEqual(sorted(ends[0], box("a"), words("One"), box("b"), words("Two"), ends[1]), [
    ["a", ["One"]],
    ["b", ["Two"]],
  ]);
});

void test("a question of the same kind over the boxes is none of their words", () => {
  const two = [box("a"), words("One"), box("b"), words("Two")] as const;
  const own = [
    ["a", ["One"]],
    ["b", ["Two"]],
  ];
  for (const asked of ["Which days?", "Which days? *", "أي الأيام؟", "どの日ですか？"])
    assert.deepEqual(sorted(words(asked), ...two, words("Choose all that fit")), own, asked);
});

void test("a note of the same kind under boxes that come after their words shifts none of them", () => {
  const note = words("Pick any");
  assert.deepEqual(sorted(words("One"), box("a"), words("Two"), box("b"), note), []);
  // A question may be the words of a box too.
  const asking = [words("Do you drive?"), box("a"), words("Do you cook?"), box("b")] as const;
  assert.deepEqual(sorted(...asking, note), []);
});

void test("no box has words where the page does not show whose they are", () => {
  // Nothing tells the question from the words of a box.
  assert.deepEqual(sorted(words("A"), box("a"), words("B"), box("b"), words("C")), []);
  // Two boxes with other kinds of parts, and one with no words.
  assert.deepEqual(sorted(box("a"), words("One"), box("b"), words("Two", "p")), []);
  assert.deepEqual(sorted(box("a"), box("b"), words("Two")), []);
  assert.deepEqual(sorted(box("a"), square("s1"), box("b"), square("s2")), []);
  // A box alone among other fields, and a box beside a radio button.
  assert.deepEqual(sorted(box("a"), words("One")), []);
  assert.deepEqual(sorted(box("a"), words("One"), radio("b"), words("Two")), []);
});
