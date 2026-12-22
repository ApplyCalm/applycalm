import assert from "node:assert/strict";
import { test } from "node:test";
import { checkTag } from "../../scripts/release-tag.ts";

void test("a release's tag is v and the app's version", () => {
  const manifest = '{ "version": "1.2.3" }';
  assert.doesNotThrow(() => checkTag("v1.2.3", manifest));
  for (const tag of ["1.2.3", "v1.2.4", ""])
    assert.throws(() => checkTag(tag, manifest), /1\.2\.3/, tag);
});
