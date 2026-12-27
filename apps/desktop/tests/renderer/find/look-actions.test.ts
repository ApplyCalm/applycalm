// What a press that goes on with a look says when it did not (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { stoppedBy } from "../../../src/renderer/find/look-actions.ts";

void test("a press that did not go on says why, and one that did says nothing", () => {
  assert.equal(stoppedBy({ kind: "looking", search: "1" }), undefined);
  assert.deepEqual(stoppedBy({ kind: "busy", search: "2" }), { busy: "2" });
  assert.equal(stoppedBy({ kind: "refused", why: "noWords" }), "noWords");
});
