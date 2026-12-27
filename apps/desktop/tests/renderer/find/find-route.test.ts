import assert from "node:assert/strict";
import { test } from "node:test";
import { addCvFrom, backFromCv } from "../../../src/renderer/find/find-route.ts";

void test("adding a CV from a search leads back to it, and from the start back to the start", () => {
  assert.equal(backFromCv(addCvFrom("12")), "#find/12");
  assert.equal(backFromCv(addCvFrom()), "#find");
  for (const other of ["cv/import", "cv/12", "cv/import/find/x"])
    assert.equal(backFromCv(other), undefined, other);
});
