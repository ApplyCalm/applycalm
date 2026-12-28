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
  way.left({ id: 11, tab: TAB, pressed: true, at: 0 });
  way.left({ id: 12, tab: TAB, pressed: true, at: 1 });
  assert.deepEqual([way.anyOf([TAB]), way.anyOf([OTHER]), way.anyOf([])], [true, false, false]);
  way.over(11);
  assert.equal(way.anyOf([OTHER, TAB]), true, "one of the two has no answer yet");
  way.over(12);
  assert.equal(way.anyOf([TAB]), false);
  way.over(12);
  assert.equal(way.anyOf([TAB]), false, "a second end of it changes nothing");
});

void test("each answer is told once, so what waits for it can go on", () => {
  const way = onTheirWay();
  let heard = 0;
  const stop = way.onOver(() => (heard += 1));
  way.left({ id: 11, tab: TAB, pressed: true, at: 0 });
  way.over(11);
  way.over(11);
  assert.equal(heard, 1);
  stop();
  way.left({ id: 12, tab: TAB, pressed: true, at: 0 });
  way.over(12);
  assert.equal(heard, 1);
});

void test("what the page sends later as part of the same press is on its way too, for a minute", () => {
  const way = onTheirWay();
  way.left({ id: 10, tab: TAB, pressed: false, at: 0 });
  assert.equal(way.anyOf([TAB]), false, "no press of the person's began it");
  way.left({ id: 11, tab: TAB, pressed: true, at: 1000 });
  way.over(11);
  // The file went first, and the form follows once its site has it.
  way.left({ id: 12, tab: TAB, pressed: false, at: 9000 });
  way.left({ id: 13, tab: OTHER, pressed: false, at: 9000 });
  assert.deepEqual([way.anyOf([TAB]), way.anyOf([OTHER])], [true, false]);
  way.over(12);
  assert.equal(way.anyOf([TAB]), false);
  way.left({ id: 14, tab: TAB, pressed: false, at: 61_001 });
  assert.equal(way.anyOf([TAB]), false, "what the page saves by itself later keeps nothing");
});

void test("a request that only asks for a page or counts a visit sends nothing", () => {
  const left = { id: 1, url: "https://maple.example/apply", method: "POST", frame: undefined };
  assert.equal(sendsNothing(left), false);
  for (const method of ["GET", "HEAD", "OPTIONS"])
    assert.equal(sendsNothing({ ...left, method }), true, method);
  assert.equal(sendsNothing({ ...left, type: "ping" }), true);
});

void test("a press is followed past its first answer until its watch ends, which is told once", () => {
  const way = onTheirWay();
  let heard = 0;
  way.onOver(() => (heard += 1));
  const press = {};
  way.follow(press, TAB);
  way.left({ id: 11, tab: TAB, pressed: true, at: 0 });
  way.over(11);
  assert.deepEqual([way.anyOf([TAB]), way.follows(TAB), way.follows(OTHER)], [false, true, false]);
  way.follow(press, OTHER);
  assert.deepEqual(
    [way.follows(TAB), way.follows(OTHER)],
    [false, true],
    "the form left from there",
  );
  way.ended(press);
  way.ended(press);
  assert.deepEqual([way.follows(OTHER), heard], [false, 2]);
});
