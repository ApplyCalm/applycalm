// The fields of a message being written: one is named once, no more than a message holds are kept,
// and those of a message that was not kept come back (docs/T3_FEATURES.md §3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELDS_MOST, type PointedField } from "@applycalm/core/message-fields";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import {
  fieldsBack,
  withField,
  withoutField,
} from "../../../src/renderer/workspace/field-draft.ts";

const asks = (question: string, more: Partial<PointedField> = {}): PointedField => ({
  question,
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/apply",
  ...more,
});
const EMPTY = boxes.get("none");
const questions = ({ fields }: typeof EMPTY) => fields.map(({ question }) => question);

void test("a field picked twice stands once, and its twin on the page beside it", () => {
  const one = withField(withField(EMPTY, asks("City", { of: 2 })), asks("City", { of: 2 }));
  assert.equal(one.fields.length, 1);
  assert.equal(withField(one, asks("City", { nth: 2, of: 2 })).fields.length, 2);
  // Two fields of one name under two headings are two fields, as the browser tells them apart.
  const current = asks("City", { over: "Current address" });
  const both = withField(withField(EMPTY, current), asks("City", { over: "Previous address" }));
  assert.equal(both.fields.length, 2);
  assert.equal(withoutField(both, current).fields[0]?.over, "Previous address");
  // The page grew a third field that reads the same, and this is still the first of them.
  assert.equal(withField(one, asks("City", { of: 3 })).fields.length, 1);
});

void test("a message full of fields takes no more until one is taken out", () => {
  let box = EMPTY;
  for (let at = 0; at <= FIELDS_MOST; at += 1) box = withField(box, asks(`Question ${at}`));
  assert.equal(box.fields.length, FIELDS_MOST);
  assert.equal(questions(box).includes(`Question ${FIELDS_MOST}`), false);
  const fewer = withoutField(box, asks("Question 3"));
  assert.equal(questions(withField(fewer, asks("Phone"))).at(-1), "Phone");
  assert.equal(questions(fewer).includes("Question 3"), false);
});

void test("the fields of a message that was not kept come back before those picked since", () => {
  const since = withField(withField(EMPTY, asks("Phone")), asks("City"));
  assert.deepEqual(questions(fieldsBack(since, [asks("City"), asks("Email")])), [
    "City",
    "Email",
    "Phone",
  ]);
});

void test("a draft that holds only a field is kept while another application is open", () => {
  const other = "field-draft-other";
  boxes.change("7", (box) => withField(box, asks("City")));
  boxes.change(other, (box) => withField(box, asks("Phone")));
  assert.deepEqual(questions(boxes.get("7")), ["City"]);
  assert.deepEqual(questions(boxes.get(other)), ["Phone"]);
  boxes.change("7", (box) => withoutField(box, asks("City")));
  assert.equal(boxes.get("7"), EMPTY);
  assert.deepEqual(questions(boxes.get(other)), ["Phone"]);
  boxes.change(other, (box) => withoutField(box, asks("Phone")));
  assert.equal(boxes.get(other), EMPTY);
});
