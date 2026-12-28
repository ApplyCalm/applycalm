import assert from "node:assert/strict";
import { test } from "node:test";
import { dropUnsent, keepUnsent, unsentFor } from "../../../src/renderer/cv-build/unsent.ts";

void test("a begun answer is there for its own question alone, until that is answered", () => {
  keepUnsent("What did you study?", "Bot");
  keepUnsent("What did you study?", "Botany");
  assert.equal(unsentFor("What did you study?"), "Botany");
  assert.equal(unsentFor("Where do you work?"), undefined);
  dropUnsent();
  assert.equal(unsentFor("What did you study?"), undefined);
});
