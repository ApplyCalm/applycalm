// The days of follow-up reminders, on the person's own calendar wherever they are.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Schema } from "effect";
import { dayAfter, dueAt, isDue, FollowUpInputSchema } from "../../src/shared/follow-ups.ts";

const parseFollowUpInput = Schema.decodeUnknownSync(FollowUpInputSchema);
const home = process.env["TZ"];
/** Moves this computer to `zone`, as a flight does. */
const moveTo = (zone: string | undefined) => {
  if (zone === undefined) delete process.env["TZ"];
  else process.env["TZ"] = zone;
};
afterEach(() => moveTo(home));

void test("a reminder comes due at nine in the morning of its day, and stays due", () => {
  assert.deepEqual(dueAt("2026-12-30"), new Date(2026, 11, 30, 9));
  assert.equal(isDue("2026-12-30", new Date(2026, 11, 30, 8, 59, 59, 999)), false);
  assert.equal(isDue("2026-12-30", new Date(2026, 11, 30, 9)), true);
  assert.equal(isDue("2026-12-30", new Date(2027, 1, 1, 0)), true);
});

void test("the days after today are counted on the calendar, over a month and a year", () => {
  assert.equal(dayAfter(new Date(2026, 11, 28, 23, 59), 7), "2027-01-04");
  assert.equal(dayAfter(new Date(2028, 1, 28, 0, 1), 1), "2028-02-29");
});

void test("a week holds seven days while the clocks change", () => {
  // Berlin loses an hour on 2027-03-28 and gains one on 2027-10-31.
  moveTo("Europe/Berlin");
  for (const [from, day, hours] of [
    [new Date(2027, 2, 24, 9), "2027-03-31", 167],
    [new Date(2027, 9, 27, 9), "2027-11-03", 169],
  ] as const) {
    assert.equal(dayAfter(from, 7), day);
    assert.equal(dueAt(day).getHours(), 9);
    assert.equal((dueAt(day).getTime() - from.getTime()) / 3_600_000, hours);
  }
});

void test("a day keeps its date in another time zone, and comes due in the morning there", () => {
  moveTo("Africa/Cairo");
  const day = dayAfter(new Date(Date.UTC(2026, 11, 23, 23, 30)), 7);
  assert.equal(day, "2026-12-31", "it is already the 24th in Cairo");
  assert.equal(dueAt(day).toISOString(), "2026-12-31T07:00:00.000Z");
  moveTo("America/Los_Angeles");
  assert.equal(dueAt(day).toISOString(), "2026-12-31T17:00:00.000Z");
  assert.equal(isDue(day, new Date("2026-12-31T07:00:00.000Z")), false);
});

void test("only a real day, the usual one or none is taken from the page", () => {
  const application = "7";
  assert.deepEqual(parseFollowUpInput({ application, day: null }), { application, day: null });
  for (const day of ["2026-12-31", "usual"])
    assert.equal(parseFollowUpInput({ application, day }).day, day);
  for (const day of ["2026-02-30", "tomorrow", undefined, 5])
    assert.throws(() => parseFollowUpInput({ application, day }));
  assert.throws(() => parseFollowUpInput({ application: "../7", day: null }));
});
