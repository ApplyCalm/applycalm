// How old the words of a phone can be that came through ApplyCalm's own server. The clock alone is a
// stand-in.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { BEAT_MS, Beats, FRESH_MS, GONE_MS } from "../../src/main/phone-beat.ts";

/** Runs `body` with a phone that has just come, whose clock moves only as `later` says. */
function withBeats(
  body: (at: {
    readonly beats: Beats;
    readonly said: number[];
    readonly gone: () => number;
    readonly later: (ms: number) => void;
  }) => void,
): void {
  mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_798_200_000_000 });
  const said: number[] = [];
  let gone = 0;
  const beats = new Beats({ say: (number) => said.push(number), gone: () => (gone += 1) });
  try {
    beats.start();
    body({ beats, said, gone: () => gone, later: (ms) => mock.timers.tick(ms) });
  } finally {
    beats.end();
    mock.timers.reset();
  }
}

void test("a phone that says each number back stays fresh, one number at a time", () =>
  withBeats(({ beats, said, gone, later }) => {
    for (let number = 1; number <= 20; number += 1) {
      later(BEAT_MS);
      assert.deepEqual(said, [number]);
      later(1000);
      beats.heard(said.splice(0)[0] ?? 0);
      later(BEAT_MS - 1000 - 1);
      assert.ok(beats.fresh, `not fresh after number ${number}`);
      later(1);
      beats.heard(said.splice(0)[0] ?? 0);
      number += 1;
    }
    assert.equal(gone(), 0);
  }));

void test("on a slow line the next number leaves as soon as the last one is back", () =>
  withBeats(({ beats, said, later }) => {
    later(BEAT_MS);
    for (let number = 1; number <= 10; number += 1) {
      assert.deepEqual(said, [number]);
      said.length = 0;
      later(BEAT_MS + 2000);
      assert.ok(beats.fresh, `not fresh before the answer to ${number}`);
      beats.heard(number);
    }
  }));

void test("what a server held back is old, however fast it comes after the numbers", () =>
  withBeats(({ beats, said, later }) => {
    later(BEAT_MS);
    assert.deepEqual(said, [1]);
    // The phone answered at once, and the server lets go of the answer and a press only now.
    later(FRESH_MS);
    beats.heard(1);
    assert.equal(beats.fresh, false);
    // The next number shows whether the phone still speaks.
    assert.deepEqual(said, [1, 2]);
    beats.heard(2);
    assert.ok(beats.fresh);
  }));

void test("a number that was not the last one, or comes twice, makes nothing fresh", () =>
  withBeats(({ beats, later }) => {
    later(BEAT_MS);
    beats.heard(1);
    later(BEAT_MS - 1);
    for (const number of [1, 3]) beats.heard(number);
    later(FRESH_MS - BEAT_MS + 1);
    beats.heard(1);
    assert.equal(beats.fresh, false);
  }));

void test("a phone that says nothing back is gone after a while, and hears one number till then", () =>
  withBeats(({ said, gone, later }) => {
    later(GONE_MS - 1);
    assert.deepEqual([said, gone()], [[1], 0]);
    later(BEAT_MS);
    assert.deepEqual([said, gone()], [[1], 1]);
  }));

void test("a computer that slept takes nothing from before", () =>
  withBeats(({ beats, later }) => {
    later(BEAT_MS);
    beats.heard(1);
    // Sleep stops every timer, and the clock on the wall goes on.
    mock.timers.setTime(Date.now() + 3_600_000);
    assert.equal(beats.fresh, false);
  }));

void test("nothing is counted before the start or after the end", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  const said: number[] = [];
  const beats = new Beats({ say: (number) => said.push(number), gone: () => assert.fail() });
  mock.timers.tick(GONE_MS * 2);
  beats.start();
  beats.end();
  mock.timers.tick(GONE_MS * 2);
  mock.timers.reset();
  assert.deepEqual(said, []);
});
