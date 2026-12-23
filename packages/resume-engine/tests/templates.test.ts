import assert from "node:assert/strict";
import { test } from "node:test";
import { CV_TEMPLATES, templateOf } from "../src/templates.ts";

void test("a CV with no template of the app's own prints as Classic", () => {
  for (const stored of [undefined, "", "classic", "Modern", "a later template", "toString"])
    assert.equal(templateOf(stored), "clean-classic");
});

void test("each template the app has is taken by the name it is stored under", () => {
  assert.deepEqual(CV_TEMPLATES, ["clean-classic", "compact", "modern"]);
  assert.deepEqual(CV_TEMPLATES.map(templateOf), CV_TEMPLATES);
});
