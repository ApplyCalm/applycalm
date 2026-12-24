import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { PhoneName } from "../../../packages/core/src/phone-link/phone-name.ts";
import { ownName } from "../src/own-name.ts";

void test("a phone is named by its maker and model, once each", () => {
  assert.equal(ownName({ brand: "google", model: "Pixel 10a" }, "Android"), "Google Pixel 10a");
  assert.equal(ownName({ brand: "Nothing", model: "nothing phone" }, "Android"), "Nothing phone");
  assert.equal(ownName({ brand: "", model: "" }, "Android"), "Android");
});

void test("the computer takes every name the phone can give", () => {
  const takes = Schema.is(PhoneName);
  for (const model of ["x".repeat(90), "Phone\u202e\n9", "\u0639", "\t"])
    assert.equal(takes(ownName({ brand: "Acme", model }, "Android")), true, model);
});
