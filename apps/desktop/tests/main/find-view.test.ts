// How a look for jobs stands, in the one word the app has for it. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { endedEarly, listedLook, nowOf, searchLook } from "../../src/main/find-view.ts";

const READ = {
  stage: "done",
  problem: null,
  found: 6,
  compared: null,
  searched: false,
  goesOn: null,
  pages: 0,
  fresh: 0,
  read: 1,
  missed: 0,
  follows: false,
} as const;
const SEARCHED = { ...READ, found: 0, searched: true } as const;

void test("each end of a look has a word of its own", () => {
  const cases = [
    ["ended", { ...READ, stage: "new", found: 0 }],
    ["reading", { ...READ, stage: "reading" }],
    ["comparing", { ...READ, stage: "judging" }],
    ["found", READ],
    ["none", { ...READ, problem: "nothingNew", found: 0 }],
    ["none", { ...READ, stage: "failed", problem: "noList", found: 0 }],
    ["compared", { ...READ, compared: 3 }],
    // The jobs are there. What is missing is the work to compare them with.
    ["found", { ...READ, stage: "failed", problem: "noProfile" }],
    ["asks", { ...READ, stage: "stopped", problem: "asks" }],
    ["cut", { ...READ, stage: "stopped" }],
    ["searching", { ...SEARCHED, stage: "searching" }],
    ["pages", SEARCHED],
    ["noPages", { ...SEARCHED, stage: "failed", problem: "noPages" }],
    ["noPages", { ...SEARCHED, stage: "failed", problem: "noResults" }],
    ["cut", { ...SEARCHED, stage: "failed", problem: "offline" }],
    ["asks", { ...SEARCHED, stage: "stopped", problem: "asks" }],
    ["cut", { ...READ, stage: "failed", problem: "usageLimit", compared: 3 }],
  ] as const;
  for (const [now, look] of cases) assert.equal(nowOf(look), now, JSON.stringify(look));
});

void test("a reading that stopped short of the list's end is told, unless the person stopped it", () => {
  for (const goesOn of ["byHand", "away", "signIn", "empty"] as const) {
    assert.ok(endedEarly({ ...READ, goesOn }));
    // The jobs were compared again since, or the web was searched.
    assert.ok(!endedEarly({ ...READ, goesOn, compared: 3 }));
    assert.ok(!endedEarly({ ...READ, goesOn, searched: true }));
    assert.ok(!endedEarly({ ...READ, goesOn, stage: "failed" }));
  }
  for (const goesOn of ["taken", "more", "end", null] as const)
    assert.ok(!endedEarly({ ...READ, goesOn }));
});

void test("the sidebar and the start page hear how it ended and how many jobs that is about", () => {
  const AT = "2026-12-27T09:00:00.000Z";
  const row = {
    id: 4,
    name: "Maps",
    pageUrl: "https://jobs.example.com/list",
    jobs: 40,
    fresh: 0,
    read: 1,
  };
  const look = { ...row, ...READ, lookedAt: AT, searchedAt: null, endedAt: AT };
  assert.deepEqual(searchLook(look), {
    now: "found",
    jobs: 40,
    about: 6,
    early: false,
    lookedAt: AT,
    endedAt: AT,
  });
  assert.equal(searchLook({ ...look, compared: 3 })?.about, 3);
  assert.equal(searchLook({ ...look, ...SEARCHED, pages: 4 })?.about, 4);
  // A list keeps the time its page was read, whenever the web was searched since.
  const LATER = "2026-12-28T09:00:00.000Z";
  assert.equal(listedLook({ ...look, searchedAt: LATER }).lookedAt, AT);
  assert.equal(searchLook({ ...look, lookedAt: null, searchedAt: LATER })?.lookedAt, LATER);
  assert.equal(searchLook(undefined), null);
  const { now, site } = listedLook({ ...look, stage: "stopped", problem: "asks" });
  assert.deepEqual([now, site], ["asks", "jobs.example.com"]);
  // The start page also hears what is new, what can be looked at again and what waits there.
  const waits = listedLook({ ...look, fresh: 5, read: 2, missed: 1, goesOn: "taken" });
  assert.deepEqual([waits.fresh, waits.read, waits.missed, waits.early], [5, 2, 1, true]);
  assert.equal(listedLook(look).early, false);
});

void test("once the person used the list, the jobs are compared and not read", () => {
  for (const goesOn of ["taken", "away"] as const)
    assert.equal(nowOf({ ...READ, stage: "reading", goesOn }), "comparing");
  assert.equal(nowOf({ ...READ, stage: "reading", goesOn: "more" }), "reading");
});
