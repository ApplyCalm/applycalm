import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { Option } from "effect";
import { draftOf } from "../../../src/profile/form-draft.ts";
import { baseOf, type FormOf } from "../../../src/profile/forms.ts";
import {
  anewWords,
  clashing,
  fieldsFor,
  problemWords,
  saveWords,
  titleOf,
} from "../../../src/screens/profile/form-words.ts";
import { wordsIn } from "../../../src/words.ts";
import { JOB, PROFILE } from "../../profile/profile-here.ts";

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

void test("each form shows the fields in its opening values", () => {
  const forms: readonly (readonly [FormOf, unknown])[] = [
    [{ kind: "contact" }, PROFILE],
    [{ kind: "preferences" }, PROFILE],
    [{ kind: "job", id: null }, PROFILE],
    [{ kind: "entry", id: null, job: "1" }, PROFILE],
    [{ kind: "study", id: null }, PROFILE],
    [{ kind: "certification", id: null }, PROFILE],
    [{ kind: "work", id: "1" }, JOB],
  ];
  for (const [of, value] of forms) {
    const base = Option.getOrThrow(baseOf(of, value));
    deepEqual(new Set(names(of.kind)), new Set(Object.keys(base?.fields ?? {})), of.kind);
  }
});

void test("a list says how long it may be", () => {
  equal(
    problemWords(t, { name: "links", problem: "lines" }, "en"),
    "Write at most 50 lines of 200 characters each",
  );
  equal(
    problemWords(t, { name: "skills", problem: "lines" }, "en"),
    "Write at most 50 skills of 200 characters each",
  );
});

void test("what both sides changed is named, and the end of a job by its last year", () => {
  const base = Option.getOrThrow(baseOf({ kind: "job", id: "1" }, JOB));
  if (base === null) throw new Error("The job is there");
  const theirs = { role: "Guide", current: "2024" };
  deepEqual(clashing(t, "job", { ...draftOf(base), theirs }), ["Role", "To"]);
  const wishes = Option.getOrThrow(baseOf({ kind: "preferences" }, PROFILE));
  if (wishes === null) throw new Error("The preferences are there");
  const pay = { ...draftOf(wishes), theirs: { salaryPer: "pay" } };
  deepEqual(clashing(t, "preferences", pay), ["Salary"]);
});

void test("the button that adds a removed job or entry again names which it is", () => {
  equal(anewWords(t, "job"), "Add as a new job");
  equal(anewWords(t, "entry"), "Add as a new entry");
});

void test("the button that saves a form says what it saves", () => {
  equal(saveWords(t, "contact"), "Save contact facts");
  const kinds = ["contact", "preferences", "job", "work", "entry", "study"] as const;
  const said = [...kinds, "certification" as const].map((kind) => saveWords(t, kind));
  equal(new Set(said).size, said.length);
});
