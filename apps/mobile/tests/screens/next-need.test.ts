// What the person goes on with after one application, without the list between them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nextNeed } from "../../src/screens/next-need.ts";
import { ROW } from "../link/phone-here.ts";

const need = (application: string) => ({ ...ROW, application });

void test("the next is the first other one that waits, as the list has them", () => {
  const waiting = [need("7"), need("8"), need("9")];
  assert.equal(nextNeed(waiting, "7")?.application, "8");
  assert.equal(nextNeed(waiting, "8")?.application, "7");
  // An application that is finished has left the list.
  assert.equal(nextNeed(waiting, "3")?.application, "7");
});

void test("one that only the computer answers comes after those the phone can", () => {
  const there = { ...need("8"), onComputer: true } as const;
  assert.equal(nextNeed([there, need("9")], "7")?.application, "9");
  assert.equal(nextNeed([there], "7")?.application, "8");
});

void test("there is no next one when nothing else waits, or nobody said what does", () => {
  assert.equal(nextNeed([need("7")], "7"), undefined);
  assert.equal(nextNeed(undefined, "7"), undefined);
});
