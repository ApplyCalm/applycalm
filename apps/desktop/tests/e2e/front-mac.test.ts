import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleIdIn } from "./front-mac.ts";

const shown = (line: string) =>
  `[ NULL ]  ASN:0x0-0x15778763: (in front) \n    ${line}\n    bundle path=[ NULL ] \n`;

void test("the front app's bundle ID is read from lsappinfo's answer", () => {
  assert.equal(
    bundleIdIn(shown('bundleID="com.applycalm.desktop.test"')),
    "com.applycalm.desktop.test",
  );
});

// The sampler asks twice: which app is in front, then its bundle ID. An app can quit in between.
void test("an app with no bundle ID, or one that quit before the second question, is no app of ours", () => {
  assert.equal(bundleIdIn(shown("bundleID=[ NULL ]")), "");
  assert.equal(bundleIdIn(""), "");
});
