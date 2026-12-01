import assert from "node:assert/strict";
import { test } from "node:test";
import { isAppAddress } from "../../src/main/app-address.ts";

void test("the app's own pages are at the app's address", () => {
  assert.equal(isAppAddress("applycalm://app/index.html"), true);
  assert.equal(isAppAddress("applycalm://app/index.html?again"), true);
});

void test("another site, another host of the scheme and an address that does not parse are not", () => {
  assert.equal(isAppAddress("https://example.com/"), false);
  assert.equal(isAppAddress("applycalm://other/index.html"), false);
  assert.equal(isAppAddress("applycalm://app@example.com/"), false);
  assert.equal(isAppAddress("about:blank"), false);
  assert.equal(isAppAddress("http://["), false);
  assert.equal(isAppAddress(""), false);
});
