import assert from "node:assert/strict";
import { test } from "node:test";
import { takenOf, writtenFor } from "./any-answers.ts";

void test("a longer word of Japanese or Korean is not taken for the short one in it", () => {
  assert.equal(writtenFor("市区町村"), "Dublin");
  assert.equal(writtenFor("市町村"), "Dublin");
  assert.equal(writtenFor("町名"), "12 Garden Row");
  assert.equal(writtenFor("성명"), "Rana Haddad");
  assert.equal(writtenFor("성"), "Haddad");
});

void test("a list's line for no choice is no answer, and None is one", () => {
  assert.equal(takenOf(["No Selection", "Certificate", "Bachelor's degree"]), "Certificate");
  assert.equal(takenOf(["-- No Selection --", "Certificate"]), "Certificate");
  assert.equal(takenOf(["None", "Associate"]), "None");
});
