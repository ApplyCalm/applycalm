// The act tool's words for a field only the person fills, in a turn that hands the tab over and in
// one that does not (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { actRefusal } from "../../src/tools/browser.ts";

void test("a field only the person fills names ac_handoff only to a turn that has it", () => {
  assert.match(actRefusal("sensitive_field", true), /call ac_handoff with sensitive_field/);
  // A question still to ask ends the turn without the handoff, as the fill prompt's step 7 says.
  assert.match(
    actRefusal("sensitive_field", true),
    /When a question is still to ask, ask it and end your turn\. When none is, call ac_handoff/,
  );
  assert.doesNotMatch(actRefusal("sensitive_field", false), /ac_handoff/);
  assert.equal(actRefusal("drawn_list", false), actRefusal("drawn_list", true));
});
