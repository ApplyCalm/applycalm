// What stands after the jobs of a list, and why ApplyCalm stopped before its end (ARCHITECTURE
// §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { stoppedEarly, wayOn } from "../../../src/renderer/find/list-end.ts";

const done = {
  stage: "done",
  jobs: 40,
  total: null,
  leftOnPage: 0,
  goesOn: null,
  searched: false,
  againOf: null,
} as const;

const EARLY = ["taken", "away", "byHand", "signIn", "empty"] as const;

void test("a list with its forty jobs offers the next ones, also when its page has some left", () => {
  assert.deepEqual(wayOn({ ...done, goesOn: "more" }), { kind: "more" });
  assert.deepEqual(wayOn({ ...done, goesOn: "more", leftOnPage: 10 }), { kind: "more" });
  assert.deepEqual(wayOn({ ...done, goesOn: "end" }), { kind: "end" });
});

void test("a look again at one page goes on after the jobs from before, and one at several does not", () => {
  const seen = { ...done, goesOn: "seen" } as const;
  assert.deepEqual(wayOn({ ...seen, againOf: 1 }), { kind: "seen" });
  assert.equal(wayOn({ ...seen, againOf: 3 }), undefined);
  assert.equal(stoppedEarly(seen), undefined);
});

void test("a list read before ApplyCalm showed more of one still has its way on", () => {
  assert.deepEqual(wayOn({ ...done, leftOnPage: 60 }), { kind: "rest", next: 40 });
  assert.deepEqual(wayOn({ ...done, leftOnPage: 3 }), { kind: "rest", next: 3 });
  assert.deepEqual(wayOn({ ...done, total: 310 }), { kind: "more" });
  assert.equal(wayOn({ ...done, total: 40 }), undefined);
});

void test("a list at work, with no job, or whose notice names the way on offers none", () => {
  assert.equal(wayOn({ ...done, goesOn: "more", stage: "judging" }), undefined);
  assert.equal(wayOn({ ...done, goesOn: "more", jobs: 0 }), undefined);
  for (const goesOn of EARLY) {
    assert.equal(wayOn({ ...done, goesOn }), undefined);
    assert.equal(wayOn({ ...done, goesOn, leftOnPage: 15 }), undefined);
  }
});

void test("why the reading stopped early is said at once, and until the next step", () => {
  for (const goesOn of EARLY) {
    assert.equal(stoppedEarly({ ...done, goesOn }), goesOn);
    assert.equal(stoppedEarly({ ...done, goesOn, stage: "judging" }), goesOn);
    // How the look ended is said alone, with its own way on.
    assert.equal(stoppedEarly({ ...done, goesOn, stage: "failed" }), undefined);
    assert.equal(stoppedEarly({ ...done, goesOn, stage: "stopped" }), undefined);
    // The AI may still sort the part read before that.
    assert.equal(stoppedEarly({ ...done, goesOn, stage: "reading" }), goesOn);
    assert.equal(stoppedEarly({ ...done, goesOn, searched: true }), undefined);
  }
  assert.equal(stoppedEarly({ ...done, goesOn: "more" }), undefined);
  assert.equal(stoppedEarly({ ...done, goesOn: "end" }), undefined);
});
