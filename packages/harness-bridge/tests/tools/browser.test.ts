// The act tool's words for a field only the person fills, in a turn that hands the tab over and in
// one that does not (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actHandoff,
  actRefusal,
  BrowserToolkit,
  moveRefusal,
  readRefusal,
} from "../../src/tools/browser.ts";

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

// A fill turn has no site card to ask with, so the fields of a page or frame on a site the person
// has not confirmed are kept empty and asked nothing of, and the tab goes to the person once the
// rest is filled (§4.4).
void test("an act given to the person names ac_handoff only to a turn that has it", () => {
  // The agent reads no frame's address, so it names the fields, and fills the others first.
  assert.match(
    actHandoff("site_not_confirmed", true),
    /^That field is on a page or in a frame of a site the person has not confirmed for the application, so ApplyCalm puts nothing in it\. Leave every field of that page or frame empty and ask no question for any of them\. A read does not show a frame's site, so ask none either for a field in any other frame\. Go on filling the application form outside that page or frame as your task says\. ApplyCalm checks each field's site as you fill it\. When that field is in a frame, ask every question still to ask about the fields in no frame, and end your turn when you asked any this turn\. When you asked none, call ac_handoff with site_not_confirmed, telling the person which form or fields to fill themselves, and that the fields of that page or frame are on a site they have not confirmed\. When another of those fields is in a frame, tell the person it may be on such a site too\. Then end your turn\.$/,
  );
  assert.doesNotMatch(actHandoff("site_not_confirmed", false), /ac_handoff/);
  assert.match(actHandoff("button_needs_human", true), /Call ac_handoff with button_needs_human/);
  assert.doesNotMatch(actHandoff("button_needs_human", false), /ac_handoff/);
});

// A page off the public web ends the turn, so the agent neither opens a page again and again nor
// reloads a form already filled (§4.4).
void test("a read or a move refused off the public web ends the turn and opens no other page", () => {
  assert.match(readRefusal("not_public"), /Read it once more\. If that read is refused too, tell/);
  for (const words of [readRefusal("not_public"), moveRefusal("not_public")]) {
    assert.match(words, /could not be looked up just now/);
    assert.match(words, /tell the person so and end your turn\.$/i);
    assert.doesNotMatch(words, /confirmed-form|job link|another page/);
  }
  assert.match(
    BrowserToolkit.tools.ac_browser_navigate.description ?? "",
    /on an address on this computer or the person's own network, or whose host could not be looked up/,
  );
});

void test("a key refused on an element the read shows as a field says which fields take keys", () => {
  assert.match(
    actRefusal("not_focusable", true),
    /an input, a select list or a text area.*even one the read shows as a field or a choice/,
  );
});
