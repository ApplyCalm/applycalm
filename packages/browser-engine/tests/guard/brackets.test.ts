import assert from "node:assert/strict";
import { test } from "node:test";
import { lessEmptyBrackets } from "../../src/guard/brackets.ts";

void test("a bracket goes only when neither it nor one inside it holds a word", () => {
  assert.equal(lessEmptyBrackets("Residence ()"), "Residence  ");
  assert.equal(lessEmptyBrackets("Residence (( ))"), "Residence  ");
  for (const text of ["Number (card)", "Number ((card) )", "Number (((card) ) )"])
    assert.equal(lessEmptyBrackets(text), text);
});
