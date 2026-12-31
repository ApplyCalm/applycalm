import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { addressOf, tapAt } from "../../src/phone-link/app-address.ts";

void test("a tap on the lock screen names one application or the list, and nothing else", () => {
  deepEqual(tapAt("applycalm://application/7"), { application: "7" });
  deepEqual(tapAt(addressOf("12")), { application: "12" });
  deepEqual(tapAt(addressOf()), { application: undefined });
  for (const other of [
    null,
    undefined,
    "",
    "applycalm://",
    "applycalm://needs/7",
    "applycalm://application/",
    "applycalm://application/7/live",
    "applycalm://application/7?approve=1",
    "applycalm://application/1234567890",
    "applycalm://settings/7",
    "https://example.com/application/7",
  ])
    equal(tapAt(other), undefined, String(other));
});
