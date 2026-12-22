import assert from "node:assert/strict";
import { test } from "node:test";
import { keepAwake, RELEASE_GRACE_MS } from "../../src/main/keep-awake.ts";

/** A computer whose blockers are counted, and whose clock moves when the test says so. */
function computer() {
  const state = { wanted: true, working: false, held: new Set<number>(), starts: 0 };
  let due: { release: () => void; ms: number } | undefined;
  const changed = keepAwake({
    hold: {
      start: () => {
        state.starts += 1;
        state.held.add(state.starts);
        return state.starts;
      },
      stop: (id) => state.held.delete(id),
    },
    wanted: () => state.wanted,
    working: () => state.working,
    later: (release, ms) => {
      due = { release, ms };
      return () => {
        due = undefined;
      };
    },
  });
  const wait = () => {
    const now = due;
    due = undefined;
    now?.release();
    return now?.ms;
  };
  return { state, changed, wait };
}

void test("a turn holds the computer awake, and a minute after the last one it may sleep", () => {
  const { state, changed, wait } = computer();
  changed();
  assert.equal(state.held.size, 0);
  state.working = true;
  changed();
  changed();
  assert.equal(state.held.size, 1);
  state.working = false;
  changed();
  assert.equal(state.held.size, 1);
  assert.equal(wait(), RELEASE_GRACE_MS);
  assert.equal(state.held.size, 0);
});

void test("the next turn within the minute keeps the same hold", () => {
  const { state, changed, wait } = computer();
  state.working = true;
  changed();
  state.working = false;
  changed();
  state.working = true;
  changed();
  assert.equal(wait(), undefined);
  assert.equal(state.held.size, 1);
  assert.equal(state.starts, 1);
});

void test("the setting turned off lets the computer sleep at once, and turned on holds a turn at work", () => {
  const { state, changed } = computer();
  state.working = true;
  changed();
  state.wanted = false;
  changed();
  assert.equal(state.held.size, 0);
  state.wanted = true;
  changed();
  assert.equal(state.held.size, 1);
});
