// The letter on an added account's mark in the agent menu.
import { equal } from "node:assert/strict";
import { test } from "node:test";
import { initialOf } from "../../../src/renderer/workspace/initial.ts";

void test("the mark shows a name's first letter, past the Arabic article", () => {
  for (const [name, letter] of [
    ["Work", "W"],
    [" side ", "S"],
    ["العمل", "ع"],
    ["عمل", "ع"],
    // Too short to be an article and a name.
    ["الف", "ا"],
    ["", ""],
  ] as const)
    equal(initialOf(name), letter, name);
});
