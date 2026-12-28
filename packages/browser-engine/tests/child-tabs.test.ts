// Which pages the person opened to look at close as they leave their application (ARCHITECTURE §5).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { closeOtherSources, closeOwn } from "../src/child-tabs.ts";
import { tabOwners } from "../src/tab-owners.ts";

// Made-up data only (AGENTS.md, rule 8).
const [AGENTS, RESULT, OPENED, POPUP] = [8801, 8802, 8803, 8804];
const all = [AGENTS, RESULT, OPENED, POPUP];
afterEach(() => {
  for (const id of all) tabOwners.forget(id);
});

/** The tabs that close once the person leaves application 1 for `next`. */
function closes(next: number | undefined, held?: number) {
  const closed: number[] = [];
  const pages = all.map((id) => ({ id, close: () => void closed.push(id) }));
  assert.deepEqual(
    closeOtherSources(pages, next, (id) => id === held),
    closed,
    "it tells which it closed",
  );
  return closed;
}

/** Application 1 on the agent's tab, with a search result, a site card's page and its window. */
function opens() {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.bindSource(RESULT, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: "https://jobs.example/apply" });
  tabOwners.inheritChild(OPENED, POPUP);
  for (const id of [RESULT, OPENED, POPUP]) tabOwners.personUsed(id);
}

void test("a page the person used after a site card stays with its application, and a search result closes", () => {
  opens();
  assert.deepEqual(closes(1), []);
  for (const next of [2, undefined]) assert.deepEqual(closes(next), [RESULT]);
  assert.deepEqual(closes(2, RESULT), [], "one a phone holds stays");
});

void test("a page opened from the site card that they only looked at closes", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: "https://jobs.example/apply" });
  assert.deepEqual(closes(2), [OPENED]);
});

void test("a page opened from the site card closes once its application left work, or its tabs went", () => {
  opens();
  tabOwners.leaveOwner(1);
  assert.deepEqual(closes(1), []);
  assert.deepEqual(closes(undefined), [RESULT, OPENED, POPUP]);
  tabOwners.bindPrimary(AGENTS, 2);
  assert.deepEqual(closes(2), [RESULT, OPENED, POPUP]);
});

/** The tabs that close as the set passes to the application `to`. */
function passes(to: number | undefined, held?: number) {
  const closed: number[] = [];
  const pages = all.map((id) => ({ id, close: () => void closed.push(id) }));
  assert.deepEqual(
    closeOwn(pages, to, (id) => id === held),
    closed,
    "it tells which it closed",
  );
  return closed;
}

void test("the tabs the person opened close as their set passes to another application, and no popup does", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  tabOwners.inheritChild(AGENTS, OPENED);
  tabOwners.markOwn(OPENED);
  tabOwners.inheritChild(OPENED, RESULT);
  assert.deepEqual(passes(1), []);
  assert.deepEqual(passes(2), [RESULT, OPENED], "with those opened from them");
  // One opened once the application left work is of that application still.
  tabOwners.forget(OPENED);
  tabOwners.leaveOwner(1);
  tabOwners.inheritChild(AGENTS, OPENED);
  tabOwners.markOwn(OPENED);
  assert.deepEqual([tabOwners.ownerOf(OPENED), passes(1)], [undefined, []]);
  assert.deepEqual(passes(undefined), [RESULT, OPENED, POPUP]);
  assert.deepEqual(passes(2, OPENED), [RESULT, POPUP], "one a phone holds stays");
});

void test("a window that a page of the first tab opened closes with the set once its application left work", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  assert.deepEqual(passes(2), [], "its application is at work");
  tabOwners.leaveOwner(1);
  assert.deepEqual(passes(1), []);
  tabOwners.bindPrimary(AGENTS, 2);
  assert.deepEqual(passes(2), [POPUP]);
  tabOwners.returnOwner(1);
  assert.deepEqual(passes(2), [], "Undo of the archive brought it back");
});

void test("a window opened before the first application of the set stays with it", () => {
  tabOwners.inheritChild(AGENTS, POPUP);
  tabOwners.bindPrimary(AGENTS, 1);
  assert.deepEqual(passes(1), []);
});
