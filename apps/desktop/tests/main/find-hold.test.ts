// The hold on a page Read its jobs opened: what counts as that page still, and what ends it
// (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { holdOf, type Move } from "../../src/main/find-hold.ts";

const LIST = "https://jobs.example.com/list";
const OTHER = "https://jobs.example.com/job/7";
const move = (url: string, more: Partial<Move> = {}): Move => ({
  url,
  sameDocument: false,
  byPage: true,
  ...more,
});

/** A tab whose moves and presses the test plays, at a time it sets. */
function tab() {
  const at = { time: 0, shown: true, gone: false };
  const [moves, presses] = [new Set<(move: Move) => void>(), new Set<() => void>()];
  const hold = holdOf({
    address: LIST,
    tells: {
      moves: (heard) => {
        moves.add(heard);
        return () => moves.delete(heard);
      },
      presses: (heard) => {
        presses.add(heard);
        return () => presses.delete(heard);
      },
      gone: () => at.gone,
    },
    onShow: () => at.shown,
    now: () => at.time,
  });
  return {
    at,
    hold,
    goes: (to: Move) => moves.forEach((heard) => heard(to)),
    pressed: () => presses.forEach((heard) => heard()),
    heard: () => moves.size + presses.size,
  };
}

void test("a page is itself while it loads, wherever its site sends it on to", () => {
  const { hold, goes } = tab();
  goes(move(LIST, { byPage: false }));
  goes(move("https://jobs.example.com/de/list"));
  hold.loaded();
  // A site may note a filter in the address of a page that stays.
  goes(move(`${LIST}?q=maps`, { sameDocument: true }));
  assert.ok(hold.stands());
});

void test("an address the person types while it loads leads to another page", () => {
  for (const url of [OTHER, "https://social.example.com/feed"]) {
    const { hold, goes } = tab();
    goes(move(LIST, { byPage: false }));
    goes(move(url, { byPage: false }));
    assert.ok(!hold.stands(), url);
  }
});

void test("a job the person clicks leads to another page, on the same site too", () => {
  for (const sameDocument of [false, true]) {
    const { hold, goes, pressed } = tab();
    pressed();
    goes(move(OTHER, { sameDocument }));
    assert.ok(!hold.stands());
  }
});

void test("a press that led nowhere, as on a cookie notice, changes nothing later", () => {
  const { at, hold, goes, pressed } = tab();
  pressed();
  assert.ok(hold.stands());
  at.time = 6000;
  goes(move(`${LIST}?page=1`, { sameDocument: true }));
  assert.ok(hold.stands());
});

void test("any other document after it has loaded is another page", () => {
  for (const to of [move(OTHER), move(LIST, { byPage: false })]) {
    const { hold, goes } = tab();
    hold.loaded();
    goes(to);
    assert.ok(!hold.stands());
  }
});

void test("another tab on show, a tab that closed and an end all let go of it", () => {
  const [other, closed, ended] = [tab(), tab(), tab()];
  other.at.shown = false;
  closed.at.gone = true;
  ended.hold.end();
  for (const { hold } of [other, closed, ended]) assert.ok(!hold.stands());
  assert.equal(ended.heard(), 0);
});
