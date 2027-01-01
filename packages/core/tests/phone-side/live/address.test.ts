import assert from "node:assert/strict";
import { test } from "node:test";
import { splitAddress } from "../../../src/phone-side/live/address.ts";

void test("an address is read as its site and what comes after", () => {
  const cases = [
    ["https://jobs.example/", "jobs.example", ""],
    ["https://jobs.example/apply/7?from=a#top", "jobs.example", "/apply/7?from=a#top"],
    ["http://127.0.0.1:4100/form", "127.0.0.1:4100", "/form"],
    [
      "https://jobs.example?next=https://other.example/",
      "jobs.example",
      "?next=https://other.example/",
    ],
    ["https://jobs.example@other.example/apply", "other.example", "/apply"],
    ["about:blank", "", "about:blank"],
    ["", "", ""],
  ] as const;
  for (const [address, site, rest] of cases)
    assert.deepEqual(splitAddress(address), { site, rest }, address);
});
