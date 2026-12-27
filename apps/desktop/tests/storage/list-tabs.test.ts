// Which tabs a list of jobs keeps from the applications' turns (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listTabs } from "../../src/main/list-tabs.ts";

const LIST = "https://jobs.example.com/search?q=maps";
const ELSEWHERE = "https://kestrel.example.com/about";

void test("a tab is kept for its list while a page of the list's site is open in it", async () => {
  const { holds, shows } = listTabs();
  const [tab, other] = [{}, {}];
  await holds(tab, LIST);
  assert.ok(shows(tab, [LIST]));
  assert.ok(shows(tab, [ELSEWHERE, "https://jobs.example.com/job/1"]));
  assert.ok(!shows(other, [LIST]));
  // Once the person went on to something else, the tab is one of those any application may take.
  assert.ok(!shows(tab, [ELSEWHERE]));
  assert.ok(!shows(tab, [""]));
});

void test("a tab is kept while its list opens, also when the page fails to", async () => {
  const { holds, shows } = listTabs();
  const [tab, load] = [{}, Promise.withResolvers<void>()];
  const held = holds(tab, LIST, () => load.promise);
  assert.ok(shows(tab, [""]));
  load.reject(new Error("The page did not open"));
  await assert.rejects(held, /did not open/);
  assert.ok(!shows(tab, [""]));
});
