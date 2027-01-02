// What the person changes in the review of a new CV on the phone, over what the computer gives.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changed,
  draftOf,
  fieldsIn,
  isChanged,
  onto,
  readDraft,
} from "../../src/jobs/new-cv-draft.ts";
import { review } from "./new-cv-here.ts";

const given = (more: Parameters<typeof review>[1] = {}) => review("a.2", more);

void test("a field put back as it was is no change", () => {
  const draft = changed(draftOf(given()), "cv-0-name", "Help desk");
  assert.deepEqual([isChanged(draft), fieldsIn(draft)["cv-0-name"]], [true, "Help desk"]);
  assert.equal(isChanged(changed(draft, "cv-0-name", "Support")), false);
});

void test("a review read again keeps each change whose field is still there", () => {
  const draft = changed(
    changed(draftOf(given()), "cv-0-name", "Help desk"),
    "entry-help-name",
    "Help centre",
  );
  const [group] = given().review.groups;
  assert.ok(group !== undefined);
  // My profile has the entry by now, so the review offers it no more.
  const less = { ...given().review, groups: [] };
  assert.deepEqual(onto(draft, given({ review: less })).changes, { "cv-0-name": "Help desk" });
  // The computer has the same words by now, so the phone has no change of its own in them.
  const same = given({ values: { "cv-0-name": "Help desk" } });
  assert.deepEqual(onto(draft, same).changes, { "entry-help-name": "Help centre" });
});

void test("what was changed on the computer is sent from the phone, and what has to be mended is not", () => {
  const draft = draftOf(given({ values: { "cv-0-name": "Help desk" } }));
  const read = readDraft(draft);
  assert.ok("input" in read);
  assert.equal(read.input.cvs[0]?.name, "Help desk");
  const empty = readDraft(changed(draft, "cv-0-name", ""));
  assert.ok("problems" in empty && "cv-0-name" in empty.problems);
});
