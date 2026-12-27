// The person's hold on the tab of a list (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Move } from "../../src/main/find-hold.ts";
import { watched, watchOf } from "../../src/main/find-watch.ts";
import { move, played } from "./played-tab.ts";

const SITE = "https://jobs.example.com";
const LIST = `${SITE}/list`;
const SECOND = `${LIST}?page=2`;

void test("a press or a move of the person's takes the tab, and a move of the app's press does not", () => {
  const own = (opens: string | undefined, to: Move) => {
    const { tells, goes } = played();
    const watch = watchOf(tells, LIST);
    watch.expects({ opens });
    goes(to);
    return watch.why();
  };
  const typed = { byPage: false };
  assert.equal(own(SECOND, move(SECOND, typed)), undefined);
  assert.equal(own(undefined, move(SECOND)), undefined, "the page's script went there");
  assert.equal(own(SECOND, move(`${SITE}/job/7`, typed)), "away", "an address the person typed");
  const { tells, goes, presses, at, heard } = played();
  const watch = watchOf(tells, LIST);
  watch.loaded();
  const told: string[] = [];
  watch.onLeft((why) => told.push(why));
  // A site may note what it shows in the address of a page that stays.
  goes(move(SECOND, { sameDocument: true }));
  assert.deepEqual([watch.why(), watch.signal.aborted], [undefined, false]);
  presses();
  goes(move(`${SITE}/job/7`));
  assert.deepEqual([watch.why(), watch.signal.aborted], ["taken", true]);
  watch.end();
  assert.equal(heard(), 0);
  // The person is told at once, and of the first cause alone.
  assert.deepEqual(told, ["taken"]);
  const shut = played();
  const other = watchOf(shut.tells, LIST);
  other.onLeft((why) => told.push(why));
  shut.closes();
  assert.deepEqual([other.why(), told.at(-1)], ["away", "away"]);
  // One that listens later hears it at once, and it alone.
  other.onLeft((why) => told.push(`${why} before`));
  assert.equal(told.at(-1), "away before");
  other.end();
  at.gone = true;
  assert.equal(watchOf(tells, LIST).why(), "away");
});

void test("the load of the list's own page is no move of the person's, until it is read", () => {
  const typed = { byPage: false };
  const { tells, goes } = played();
  const watch = watchOf(tells, LIST);
  goes(move(LIST, typed));
  // A site may send it on, as to set a cookie first.
  goes(move(`${LIST}?lang=en`));
  assert.equal(watch.why(), undefined);
  watch.loaded();
  goes(move(LIST));
  assert.equal(watch.why(), "away");
  const elsewhere = played();
  const other = watchOf(elsewhere.tells, LIST);
  elsewhere.goes(move(`${SITE}/job/7`, typed));
  assert.equal(other.why(), "away", "an address the person typed while it loaded");
});

void test("a hold ends with a step that fails or comes to nothing, and stays with any other", async () => {
  const [kept, dropped, failed] = [played(), played(), played()];
  const held = (tab: typeof kept) => watchOf(tab.tells, LIST);
  assert.equal(await watched(held(kept), () => Promise.resolve(1)), 1);
  assert.ok(kept.heard() > 0);
  await watched(
    held(dropped),
    () => Promise.resolve(1),
    (came) => came > 1,
  );
  assert.equal(dropped.heard(), 0);
  await assert.rejects(watched(held(failed), () => Promise.reject(new Error("No page opened"))));
  assert.equal(failed.heard(), 0);
});
