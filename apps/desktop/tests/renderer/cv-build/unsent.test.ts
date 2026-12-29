import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askKey,
  dropAllUnsent,
  dropUnsent,
  keepUnsent,
  unsentFor,
} from "../../../src/renderer/cv-build/unsent.ts";

void test("each begun answer is there for its own question, until that is answered or all end", () => {
  const [study, work] = ["What did you study?", "Where do you work?"];
  keepUnsent(work, "At a book");
  keepUnsent(study, "Bot");
  keepUnsent(study, "Botany");
  // Back from the second question, Next on the first one drops only its own.
  dropUnsent(work);
  assert.deepEqual([unsentFor(work), unsentFor(study)], [undefined, "Botany"]);
  dropAllUnsent();
  assert.equal(unsentFor(study), undefined);
});

const gap = (question: string) => askKey({ about: "gap", question, why: "" });

void test("the app's own question is the same one in each language, and each of the agent's is its own", () => {
  assert.equal(askKey({ about: "work", question: "", why: "" }), askKey({ about: "work" }));
  assert.notEqual(askKey({ about: "work" }), askKey({ about: "study" }));
  assert.notEqual(gap("What did you do at Orchard Lane?"), gap("What did you study?"));
  assert.notEqual(gap("work"), askKey({ about: "work" }));
});
