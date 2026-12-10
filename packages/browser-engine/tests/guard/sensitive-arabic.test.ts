// Arabic's "your" and "my" read as "the" (ARCHITECTURE §4.4). Made-up words only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ownForm } from "../../src/guard/sensitive-arabic.ts";

void test("a noun with Arabic's your or my reads with the, and one that has the already stays", () => {
  assert.equal(ownForm("رقم بطاقتك"), "رقم البطاقه");
  assert.equal(ownForm("بياناتك البنكيه"), "البيانات البنكيه");
  assert.equal(ownForm("حسابك"), "الحساب");
  assert.equal(ownForm("بنككم"), "البنك");
  assert.equal(ownForm("هويتي"), "الهويه");
  assert.equal(ownForm("الحساب البنكي"), "الحساب البنكي");
  assert.equal(ownForm("الخاص بك"), "الخاص بك");
});
