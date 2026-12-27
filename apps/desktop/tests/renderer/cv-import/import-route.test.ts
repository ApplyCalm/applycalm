import assert from "node:assert/strict";
import { test } from "node:test";
import { importFrom, savedTo, waitingIn } from "../../../src/renderer/cv-import/import-route.ts";
import { addCvFrom } from "../../../src/renderer/find/find-route.ts";

void test("Add CV on an application names it in the import's address, and elsewhere names none", () => {
  assert.equal(importFrom("#workspace/12"), "cv/import/12");
  for (const address of ["", "#cv", "#workspace/new", "#workspace/12/forks"])
    assert.equal(importFrom(address), "cv/import", address);
});

void test("the import reads the application that waits from its address", () => {
  assert.equal(waitingIn("cv/import/12"), 12);
  for (const route of ["cv/import", "setup/cvs", "cv/import/0", "cv/import/x"])
    assert.equal(waitingIn(route), null, route);
});

void test("adding a CV from a search leads back to it, and from the start back to the start", () => {
  assert.deepEqual(waitingIn(addCvFrom("12")), { find: 12 });
  assert.deepEqual(waitingIn(addCvFrom()), { find: null });
  assert.equal(waitingIn("cv/import/find/x"), null);
  assert.equal(savedTo({ cvs: [3], find: 12 }), "#find/12");
  assert.equal(savedTo({ cvs: [3], find: null }), "#find");
});

void test("a Save leads back to the application, else to the first new CV, else to My profile", () => {
  assert.equal(savedTo({ cvs: [3, 4], application: 12 }), "#workspace/12");
  assert.equal(savedTo({ cvs: [3, 4] }), "#cv/3/added");
  assert.equal(savedTo({ cvs: [] }), "#profile");
});
