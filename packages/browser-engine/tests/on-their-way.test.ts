// What the person sent and no site answered yet, which keeps an application in its browser profile
// (ARCHITECTURE §4.1). It must end by itself, or the person could never change the profile.
import assert from "node:assert/strict";
import { test } from "node:test";
import { onTheirWay, sendsNothing } from "../src/on-their-way.ts";

const TAB = 1;
const OTHER = 2;

void test("a form the person sent is on its way until its site answers", () => {
  const way = onTheirWay();
  assert.equal(way.anyOf([TAB]), false);
  way.left(11, TAB);
  way.left(12, TAB);
  assert.deepEqual([way.anyOf([TAB]), way.anyOf([OTHER]), way.anyOf([])], [true, false, false]);
  way.over(11);
  assert.equal(way.anyOf([OTHER, TAB]), true, "one of the two has no answer yet");
  way.over(12);
  assert.equal(way.anyOf([TAB]), false);
  way.over(12);
  assert.equal(way.anyOf([TAB]), false, "a second end of it changes nothing");
});

void test("a request that only asks for a page or counts a visit sends nothing", () => {
  const left = { id: 1, url: "https://maple.example/apply", method: "POST", frame: undefined };
  assert.equal(sendsNothing(left), false);
  for (const method of ["GET", "HEAD", "OPTIONS"])
    assert.equal(sendsNothing({ ...left, method }), true, method);
  assert.equal(sendsNothing({ ...left, type: "ping" }), true);
});
