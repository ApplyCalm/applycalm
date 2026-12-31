import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, test } from "node:test";
import { computer } from "./known-computer.ts";

void test("two computers with the same name have separate folders that go with the test", () => {
  const first = computer("same").place.data;
  const second = computer("same").place.data;
  after(() => {
    assert.ok(!existsSync(first));
    assert.ok(!existsSync(second));
  });
  assert.notEqual(first, second);
});
