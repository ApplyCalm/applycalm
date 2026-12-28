import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { fieldsFor, problemWords, titleOf } from "../../../src/screens/profile/form-words.ts";
import { wordsIn } from "../../../src/words.ts";

const { t } = wordsIn("en");
const names = (kind: Parameters<typeof fieldsFor>[1], fields: Record<string, string> = {}) =>
  fieldsFor(t, kind, fields).map(({ name }) => name);

void test("a new row has a title of its own", () => {
  equal(titleOf(t, { kind: "job", id: null }), "New job");
  equal(titleOf(t, { kind: "job", id: "1" }), "Edit job");
  equal(titleOf(t, { kind: "contact" }), "Contact facts");
});

void test("a job the person still has asks for no last year", () => {
  deepEqual(names("job"), ["company", "role", "from", "current", "to"]);
  deepEqual(names("job", { current: "on" }), ["company", "role", "from", "current"]);
});

void test("every field of a form has words, and a list says how long it may be", () => {
  for (const kind of ["contact", "preferences", "work", "entry", "study", "certification"] as const)
    for (const { label } of fieldsFor(t, kind, {})) ok(label !== "");
  equal(
    problemWords(t, { name: "links", problem: "lines" }, "en"),
    "Write at most 50 lines of 200 characters each",
  );
  equal(
    problemWords(t, { name: "skills", problem: "lines" }, "en"),
    "Write at most 50 skills of 200 characters each",
  );
});
