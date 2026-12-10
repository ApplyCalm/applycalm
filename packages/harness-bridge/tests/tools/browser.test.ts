// The act tool's words for a field only the person fills, in a turn that hands the tab over and in
// one that does not (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { actRefusal } from "../../src/tools/browser.ts";

void test("a field only the person fills names ac_handoff only to a turn that has it", () => {
  assert.match(actRefusal("sensitive_field", true), /call ac_handoff with sensitive_field/);
  // Questions still to ask end the turn without the handoff, all asked at once, as step 7 says.
  assert.match(
    actRefusal("sensitive_field", true),
    /When questions are still to ask, ask them all and end your turn\. When none is, call ac_handoff/,
  );
  assert.doesNotMatch(actRefusal("sensitive_field", false), /ac_handoff/);
  assert.equal(actRefusal("drawn_list", false), actRefusal("drawn_list", true));
});

void test("a key refused on an element the read shows as a field says which fields take keys", () => {
  assert.match(
    actRefusal("not_focusable", true),
    /an input, a select list or a text area.*even one the read shows as a field or a choice/,
  );
});
