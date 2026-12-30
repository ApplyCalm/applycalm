// What the person sent and no site answered yet, which keeps an application in its browser profile
// (ARCHITECTURE §4.1). It must end by itself, or the person could never change the profile.
import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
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

void test("a press is forgotten a minute after it, as the next one comes in any tab", () => {
  const way = onTheirWay();
  way.left({ id: 11, tab: TAB, pressed: true, at: 0 });
  way.over(11);
  way.left({ id: 12, tab: OTHER, pressed: true, at: 60_000 });
  way.left({ id: 13, tab: TAB, pressed: false, at: 60_000 });
  assert.equal(way.anyOf([TAB]), true, "the minute is not over yet");
  way.over(13);
  way.left({ id: 14, tab: OTHER, pressed: true, at: 60_001 });
  // Told with an earlier time than the press before it, so only a press still kept can take it.
  way.left({ id: 15, tab: TAB, pressed: false, at: 60_000 });
  assert.equal(way.anyOf([TAB]), false);
});

void test("a request that only asks for a page or counts a visit sends nothing", () => {
  const left = { id: 1, url: "https://maple.example/apply", method: "POST", frame: undefined };
  assert.equal(sendsNothing(left), false);
  for (const method of ["GET", "HEAD", "OPTIONS"])
    assert.equal(sendsNothing({ ...left, method }), true, method);
  assert.equal(sendsNothing({ ...left, type: "ping" }), true);
});

/** What is on its way, with `at` for the seconds since the start, as the clock of the test tells. */
function timed(mock: TestContext["mock"]) {
  mock.timers.enable({ apis: ["setTimeout"] });
  const way = onTheirWay();
  let now = 0;
  let next = 0;
  let heard = 0;
  way.onOver(() => (heard += 1));
  return {
    way,
    heard: () => heard,
    at: (seconds: number) => {
      mock.timers.tick(seconds * 1000 - now);
      now = seconds * 1000;
    },
    leaves: (pressed: boolean) => {
      next += 1;
      way.left({ id: next, tab: TAB, pressed, at: now });
      return next;
    },
  };
}

void test("a tab stays while the form may still follow its file, however long the file took, and until the form is answered", (t) => {
  const { way, at, leaves, heard } = timed(t.mock);
  const file = leaves(true);
  at(65);
  way.over(file);
  assert.deepEqual([way.anyOf([TAB]), way.holds(TAB), way.holds(OTHER)], [false, true, false]);
  at(65.1);
  const form = leaves(false);
  at(90);
  assert.equal(way.holds(TAB), true, "no site answered the form yet");
  const before = heard();
  way.over(form);
  assert.deepEqual([way.holds(TAB), heard() - before], [false, 1]);
});

void test("a tab goes once ten seconds passed after its last answer, which is told", (t) => {
  const { way, at, leaves, heard } = timed(t.mock);
  assert.equal(way.holds(TAB), false);
  const [file, form] = [leaves(true), leaves(true)];
  assert.equal(way.holds(TAB), true);
  at(1);
  way.over(file);
  at(5);
  way.over(form);
  at(14.9);
  assert.deepEqual([way.holds(TAB), heard()], [true, 2]);
  at(15);
  assert.deepEqual([way.holds(TAB), heard()], [false, 3]);
});

void test("a page that saves for ever holds its tab for no longer than what came of the press", (t) => {
  const { way, at, leaves } = timed(t.mock);
  way.over(leaves(true));
  const held = [];
  for (let seconds = 5; seconds <= 90; seconds += 5) {
    at(seconds);
    way.over(leaves(false));
    if (way.holds(TAB)) held.push(seconds);
  }
  assert.equal(held.at(-1), 65);
});

void test("a request that the site moves on after a newer press holds its tab no longer than one of that press", (t) => {
  const { way, at, leaves } = timed(t.mock);
  const file = leaves(true);
  at(65);
  way.over(file);
  const form = leaves(false);
  const newer = leaves(true);
  way.left({ id: form, tab: TAB, pressed: false, at: 65_000 });
  way.over(form);
  way.over(newer);
  at(75);
  assert.equal(way.holds(TAB), false);
});
