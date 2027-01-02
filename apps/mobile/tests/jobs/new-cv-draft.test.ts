// What the person changes in the review of a new CV on the phone, over what the computer gives.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changed,
  draftOf,
  endsToGive,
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

void test("what both sides changed keeps the computer's words beside the person's", () => {
  const draft = changed(draftOf(given()), "cv-0-name", "Help desk");
  const there = given({ values: { "cv-0-name": "Desk", "cv-0-title": "Lead" } });
  const both = onto(draft, there);
  assert.deepEqual(
    [both.changes, both.theirs],
    [{ "cv-0-name": "Help desk" }, { "cv-0-name": "Desk" }],
  );
  // What the computer alone changed is simply there.
  assert.equal(fieldsIn(both)["cv-0-title"], "Lead");
  // It stays until the person chooses, also when the review is read once more as it was.
  assert.deepEqual(onto(both, there).theirs, { "cv-0-name": "Desk" });
  assert.deepEqual(changed(both, "cv-0-name", "Front desk").theirs, { "cv-0-name": "Desk" });
  const taken = changed(both, "cv-0-name", "Desk");
  assert.deepEqual([taken.changes, taken.theirs], [{}, {}]);
  // A change the computer did not touch has nothing of the computer beside it.
  assert.deepEqual(onto(draft, given({ mark: "c".repeat(64) })).theirs, {});
});

/** A review whose one entry has an end somebody has to give. */
const asked = (more: Parameters<typeof review>[1] = {}) => {
  const { review: found } = given();
  const groups = found.groups.map((group) => ({
    ...group,
    entries: group.entries.map((entry) => ({ ...entry, from: "2021", askedEnd: "2019" })),
  }));
  return given({ review: { ...found, groups }, ...more });
};
const [end, year] = ["entry-help-end", "entry-help-endYear"];

void test("the end of an entry and its year stand or go together", () => {
  const first = asked({ values: { [end]: "other", [year]: "2022" } });
  const later = changed(draftOf(first), year, "2023");
  // The computer says by now that it goes on, over which the person's year alone would be lost.
  const goesOn = onto(later, asked({ values: { [end]: "now", [year]: "2022" } }));
  assert.deepEqual([fieldsIn(goesOn)[end], fieldsIn(goesOn)[year]], ["other", "2023"]);
  assert.deepEqual(goesOn.theirs, { [end]: "now" });
  const now = onto(
    changed(draftOf(first), end, "now"),
    asked({ values: { [end]: "other", [year]: "2024" } }),
  );
  assert.deepEqual([fieldsIn(now)[end], now.theirs], ["now", { [end]: "2024" }]);
  // Both say the same by now, whatever year stands behind it.
  const same = onto(changed(draftOf(first), end, "now"), asked({ values: { [end]: "now" } }));
  assert.deepEqual([same.changes, same.theirs], [{}, {}]);
});

void test("an end is asked of what is kept, and of a job that keeps something under it", () => {
  const draft = draftOf(asked());
  assert.deepEqual([...endsToGive(draft)], ["help"]);
  assert.deepEqual([...endsToGive(changed(draft, "keep-help", ""))], []);
  const { review: found } = given();
  const [group] = found.groups;
  const [under] = group?.entries ?? [];
  assert.ok(group !== undefined && under !== undefined);
  const own = { ...under, id: "job", type: "role", from: "2021", askedEnd: "2019" } as const;
  const job = { ...group, role: "Engineer", entries: [own, under] };
  const both = draftOf(given({ review: { ...found, groups: [job] } }));
  // The job is saved with its dates as long as something under it is.
  assert.deepEqual([...endsToGive(changed(both, "keep-job", ""))], ["job"]);
  const none = changed(changed(both, "keep-job", ""), "keep-help", "");
  assert.deepEqual([...endsToGive(none)], []);
});

void test("an entry corrected here and left out on the computer asks which of the two it is", () => {
  const draft = changed(draftOf(given()), "entry-help-text", "Wrote it.");
  const out = onto(draft, given({ values: { "keep-help": "" } }));
  assert.equal(fieldsIn(out)["keep-help"], "on");
  assert.deepEqual(out.theirs, { "keep-help": "" });
  // One the person left out here stays out, whatever the computer does with its words.
  const mine = onto(
    changed(draftOf(given()), "keep-help", ""),
    given({ values: { "entry-help-text": "Wrote more." } }),
  );
  assert.deepEqual([mine.changes, mine.theirs], [{ "keep-help": "" }, {}]);
});

void test("a contact fact that is no choice any more goes with the change that chose it", () => {
  const draft = changed(draftOf(given()), "contact-email", "");
  const contact = [{ field: "email", choices: ["rana@example.com", "rana@work.example"] }] as const;
  const now = given({ review: { ...given().review, contact } });
  assert.deepEqual([onto(draft, now).changes, onto(draft, now).theirs], [{}, {}]);
});

void test("a name that My profile has by now is asked for no more, and goes", () => {
  const nameless = given({ review: { ...given().review, nameMissing: true } });
  const draft = changed(draftOf(nameless), "full-name", "Rana Example");
  assert.deepEqual(onto(draft, nameless).changes, { "full-name": "Rana Example" });
  assert.deepEqual(onto(draft, given()).changes, {});
});

void test("what was changed on the computer is sent from the phone, and what has to be mended is not", () => {
  const draft = draftOf(given({ values: { "cv-0-name": "Help desk" } }));
  const read = readDraft(draft);
  assert.ok("input" in read);
  assert.equal(read.input.cvs[0]?.name, "Help desk");
  const empty = readDraft(changed(draft, "cv-0-name", ""));
  assert.ok("problems" in empty && "cv-0-name" in empty.problems);
});
