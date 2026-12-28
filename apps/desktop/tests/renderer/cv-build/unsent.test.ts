import assert from "node:assert/strict";
import { test } from "node:test";
import {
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
