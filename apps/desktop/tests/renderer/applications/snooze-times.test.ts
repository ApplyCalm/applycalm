import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import { morningAfter, snoozeTimes } from "../../../src/renderer/applications/snooze-times.ts";

void test("the days a snooze offers run in date order, each day once", async () => {
  const instance = createInstance();
  const t = await instance.init({
    lng: "en",
    resources: {
      en: { translation: { record: { snoozeTomorrow: "Tomorrow", snoozeWeek: "In a week" } } },
    },
  });
  const now = new Date(2026, 11, 23, 16);
  const times = snoozeTimes(t, now, "en");
  assert.deepEqual(
    times.map(({ until }) => until),
    Array.from({ length: 60 }, (_, index) => new Date(2026, 11, 24 + index, 9).toISOString()),
  );
  assert.equal(times[0]?.label, "Tomorrow");
  assert.equal(times[6]?.label, "In a week");
});

void test("a snooze ends at nine in the morning, on the person's own clock", () => {
  const late = new Date(2026, 11, 31, 23, 59);
  assert.deepEqual(morningAfter(late, 1), new Date(2027, 0, 1, 9));
  assert.deepEqual(morningAfter(late, 7), new Date(2027, 0, 7, 9));
  // A clock that moves for summer still reads nine.
  for (const days of [90, 180, 270]) assert.equal(morningAfter(late, days).getHours(), 9);
});
