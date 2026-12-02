import assert from "node:assert/strict";
import { test } from "node:test";
import { isAddressOf, isAppAddress } from "../../src/main/app-address.ts";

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

void test("in a dev build the dev server's pages count too, and nothing else on that host", () => {
  const dev = "http://127.0.0.1:5199";
  assert.equal(isAddressOf("http://127.0.0.1:5199/index.html", dev), true);
  assert.equal(isAddressOf("applycalm://app/index.html", dev), true);
  assert.equal(isAddressOf("http://127.0.0.1:5200/", dev), false);
  assert.equal(isAddressOf("http://127.0.0.1:5199/", undefined), false);
});
