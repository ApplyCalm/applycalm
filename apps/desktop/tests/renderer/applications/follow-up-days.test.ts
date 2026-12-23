import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import {
  followUpDate,
  followUpDays,
  followUpDue,
  laterDay,
} from "../../../src/renderer/applications/follow-up-days.ts";

const NOW = new Date(2026, 11, 23, 16);

const due = (followUpOn: string, now: Date) => followUpDue({ followUpOn }, now);

void test("the days on offer start tomorrow, each once, and name tomorrow and a week from now", async () => {
  const instance = createInstance();
  const t = await instance.init({
    lng: "en",
    resources: {
      en: { translation: { record: { snoozeTomorrow: "Tomorrow", snoozeWeek: "In a week" } } },
    },
  });
  const days = followUpDays(t, NOW, "en");
  assert.equal(new Set(days.map(({ value }) => value)).size, 60);
  assert.deepEqual(
    [days[0], days[6], days[8]].map((day) => [day?.value, day?.label]),
    [
      ["2026-12-24", "Tomorrow"],
      ["2026-12-30", "In a week"],
      ["2027-01-01", days[8]?.label],
    ],
  );
  // Every label stands for the day it sets.
  for (const [index, { value }] of days.entries())
    assert.equal(followUpDate(value).getDate(), new Date(2026, 11, 24 + index).getDate());
});

void test("a reminder put off comes three days later, across the end of a month", () => {
  assert.equal(laterDay(NOW), "2026-12-26");
  assert.equal(laterDay(new Date(2026, 11, 30, 23, 59)), "2027-01-02");
});

void test("a reminder is due from nine in the morning of its day, and none is never due", () => {
  assert.equal(due("2026-12-23", new Date(2026, 11, 23, 8, 59)), false);
  assert.equal(due("2026-12-23", new Date(2026, 11, 23, 9)), true);
  assert.equal(due("2026-12-24", NOW), false);
  assert.equal(followUpDue({}, NOW), false);
});
