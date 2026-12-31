// Where each application in the line stands, what a step does with it, and how a press starts it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { atWorkIn } from "@applycalm/core/phone-link/lock-screen";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import ar from "../../locales/ar/app.json" with { type: "json" };
import en from "../../locales/en/app.json" with { type: "json" };
import {
  atWorkBeside,
  limitsIn,
  lineRows,
  stillOpen,
  waitsUntilContinue,
} from "../../src/screens/line-rows.ts";

type Line = NonNullable<NeedsYou["line"]>;
const at = (application: string, company: string | null, role: string | null) => ({
  application,
  company,
  role,
});
const BOOKS = at("1", "Harbour Lane Books", "Shop manager");
const MAPS = at("2", "Kestrel Maps", "Map editor");
const BAKERY = at("3", "Corner Bakery", "Baker");
const NEW = at("4", null, null);
const turn = { why: "turn", room: true } as const;

const line = (running: Line["running"], ...entries: Line["entries"]): Line => ({
  running,
  sideBySide: true,
  entries,
});

void test("the next to start names the one at work, and the others say their place", () => {
  const rows = lineRows(line(BOOKS, { ...MAPS, ...turn }, { ...BAKERY, ...turn }));
  assert.deepEqual(
    rows.map(({ says }) => says),
    [
      { kind: "startsAfter", name: "Harbour Lane Books" },
      { kind: "place", place: 2, total: 2 },
    ],
  );
});

void test("beside several at work the next to start names none", () => {
  const several = { ...line(BOOKS, { ...MAPS, ...turn }), alsoRunning: [BAKERY] };
  const [row] = lineRows(several);
  assert.deepEqual(row?.says, { kind: "next" });
  assert.deepEqual(atWorkIn(several), [BOOKS, BAKERY]);
  const working = [BOOKS, BAKERY, NEW].map((one) => ({ ...one, working: true as const }));
  assert.deepEqual(atWorkBeside(working, several), [{ ...NEW, working: true }]);
});

void test("a step names the entry it goes before, and each end has one step alone", () => {
  const entries = [MAPS, BAKERY, NEW].map((one) => ({ ...one, ...turn }));
  const rows = lineRows(line(BOOKS, ...entries));
  assert.deepEqual(
    rows.map(({ up, down }) => [up, down]),
    [
      [undefined, { before: "4" }],
      [{ before: "2" }, { before: null }],
      [{ before: "3" }, undefined],
    ],
  );
});

void test("one that waits for its website names the one at work there, and lets others pass", () => {
  const says = (site: Line["running"]) =>
    lineRows(line(BOOKS, { ...MAPS, ...turn, first: true, site }, { ...BAKERY, ...turn })).map(
      (row) => row.says,
    );
  const next = { kind: "startsAfter", name: "Harbour Lane Books" };
  assert.deepEqual(says(BOOKS), [{ kind: "waitsForSite", name: "Harbour Lane Books" }, next]);
  const same = { ...MAPS, application: "9", role: "Surveyor" };
  assert.deepEqual(says(same)[0], { kind: "waitsForSite", name: "Surveyor" });
  for (const nameless of [NEW, null])
    assert.deepEqual(says(nameless)[0], { kind: "waitsForSite", name: undefined });
});

const starts = (...entries: Line["entries"]) =>
  lineRows(line(BOOKS, ...entries)).map((row) => row.starts);

void test("a press starts an entry now, or next where it waits still, and the first has none", () => {
  const waits = { ...turn, first: true } as const;
  assert.deepEqual(starts({ ...MAPS, ...waits }, { ...BAKERY, ...waits }), [undefined, "next"]);
  assert.deepEqual(starts({ ...MAPS, ...turn }), ["now"]);
  // One from before a restart starts nothing by itself, wherever it stands.
  assert.deepEqual(starts({ ...MAPS, ...waits, why: "restart" }), ["next"]);
  // The first one at a usage limit rests until the person starts it all the same.
  assert.deepEqual(
    starts({ ...MAPS, ...waits, rests: { at: "2026-12-30T18:00:00.000Z", told: true } }),
    ["next"],
  );
  assert.deepEqual(starts({ ...MAPS, ...waits, room: false }), [undefined]);
});

void test("one whose website is in use only moves to the front, as others can pass it", () => {
  const site = { ...BAKERY, ...turn, first: true, site: BOOKS } as const;
  assert.deepEqual(starts({ ...MAPS, ...turn, first: true }, site), [undefined, "front"]);
});

void test("a computer from before, whose Start now stops the one at work, offers it beside none", () => {
  const { sideBySide: _, ...older } = line(BOOKS, { ...MAPS, ...turn });
  assert.equal(lineRows(older)[0]?.starts, undefined);
  assert.equal(lineRows({ ...older, running: null })[0]?.starts, "now");
});

void test("one that waits after a restart or for room says so, and so does one that starts next", () => {
  const says = (running: Line["running"], entry: Pick<Line["entries"][number], "why" | "room">) =>
    lineRows(line(running, { ...MAPS, ...entry }))[0]?.says.kind;
  assert.equal(says(null, { why: "restart", room: true }), "notStarted");
  assert.equal(says(null, { why: "forms", room: false }), "waitsForRoom");
  assert.equal(says(BOOKS, { why: "turn", room: false }), "waitsForRoom");
  assert.equal(says(null, turn), "waits");
  assert.equal(says(NEW, turn), "next");
  // The first one after a restart does not start by itself, so the next one is the next to start.
  const rows = lineRows(
    line(BOOKS, { ...MAPS, why: "restart", room: true }, { ...BAKERY, ...turn }),
  );
  assert.equal(rows[1]?.says.kind, "startsAfter");
});

void test("one whose AI is at its usage limit says so, and the next to start is one that can", () => {
  const later = { at: "2026-12-30T18:00:00.000Z", told: true };
  const sooner = { at: "2026-12-30T15:00:00.000Z", told: false };
  const waits = line(
    BOOKS,
    { ...MAPS, ...turn, rests: later },
    { ...BAKERY, ...turn },
    { ...NEW, ...turn, rests: sooner },
    { ...MAPS, application: "9", ...turn, rests: later },
  );
  assert.deepEqual(
    lineRows(waits).map(({ says }) => says.kind),
    ["waitsForLimit", "startsAfter", "waitsForLimit", "waitsForLimit"],
  );
  assert.deepEqual(limitsIn(waits), [later, sooner]);
  // One whose account another application tries now waits for how that ends.
  const tried = { ...sooner, trying: true } as const;
  const both = [sooner, tried].map((rests) => ({ ...NEW, ...turn, rests }));
  assert.deepEqual(limitsIn(line(BOOKS, ...both)), [sooner, tried]);
  // One with no room for its page says that alone.
  const full = { ...MAPS, why: "forms", room: false, rests: later } as const;
  assert.deepEqual(limitsIn(line(BOOKS, full, { ...BAKERY, ...turn })), []);
});

void test("the line waits for Continue while one of its entries is from before a restart", () => {
  const after = { ...MAPS, why: "restart", room: true } as const;
  assert.equal(waitsUntilContinue(line(null, after)), true);
  assert.equal(waitsUntilContinue(line(BOOKS, { ...MAPS, ...turn })), false);
});

void test("the words over Continue speak of the rows that wait for it, as others start without it", () => {
  const entries = [{ ...MAPS, why: "restart", room: true } as const, { ...BAKERY, ...turn }];
  assert.equal(waitsUntilContinue(line(BOOKS, ...entries)), true);
  for (const { line: words } of [en, ar])
    assert.ok(words.afterRestart.includes(words.notStarted), words.afterRestart);
  // A row also waits for it when the phone that had started it was removed, with the app open.
  assert.doesNotMatch(en.line.afterRestart, /closed/u);
  assert.doesNotMatch(ar.line.afterRestart, /أُغلق/u);
});

void test("the menu of a row that left the line is closed, and stays closed once it is back", () => {
  const [both, one] = [line(null, { ...MAPS, ...turn }, { ...BAKERY, ...turn }), line(null)];
  assert.equal(stillOpen(both, "3"), "3");
  const after = stillOpen(one, "3");
  assert.equal(after, undefined);
  assert.equal(stillOpen(both, after), undefined);
});

void test("the one the line names as at work is not listed a second time", () => {
  const atWork = [{ ...BOOKS, working: true } as const, BAKERY];
  assert.deepEqual(atWorkBeside(atWork, line(BOOKS, { ...MAPS, ...turn })), [BAKERY]);
  assert.deepEqual(atWorkBeside(atWork, undefined), atWork);
  assert.deepEqual(atWorkBeside(undefined, undefined), []);
});
