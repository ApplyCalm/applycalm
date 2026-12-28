// The addresses of Your turn, and where something that waits is opened from the rest of the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Listed, Waiting } from "../../../src/renderer/preview/model.ts";
import { waitingNow } from "../../../src/renderer/frame/waiting-now.ts";
import {
  askOf,
  nextStep,
  placeOf,
  placeShown,
  rowShown,
  shownSince,
  turnInRoute,
  turnRoute,
  waitingRoute,
} from "../../../src/renderer/turn/turn-route.ts";

const NOW = new Date("2026-12-28T10:00:00.000Z");
const listed = (id: string, waiting: Waiting): Listed => ({
  id,
  waiting,
  role: `Role ${id}`,
  company: `Company ${id}`,
  status: "needsYou",
  changed: NOW,
});
const now = (...workingOn: Listed[]) => waitingNow({ workingOn, now: NOW });

void test("an address of the page names a place and what is open there", () => {
  assert.deepEqual(turnInRoute("applications/turn"), {});
  assert.deepEqual(turnInRoute("applications/turn/ready"), { kind: "ready" });
  assert.deepEqual(turnInRoute(turnRoute("addresses", "7")), { kind: "addresses", id: "7" });
  assert.deepEqual(turnInRoute("applications/turn/addresses/see/7"), {
    kind: "addresses",
    see: "7",
  });
  assert.deepEqual(turnInRoute("applications/turn/elsewhere"), {});
  assert.equal(turnInRoute("applications/7"), undefined);
  assert.equal(turnInRoute("applications/turned"), undefined);
});

void test("one that waits opens itself, and several open the page", () => {
  assert.equal(waitingRoute(now()), undefined);
  assert.equal(waitingRoute(now(listed("4", "site"))), "workspace/4");
  assert.equal(waitingRoute(now(listed("4", "site"), listed("5", "fit"))), "applications/turn");
});

void test("a notification opens its own kind while several wait, or else its application", () => {
  const several = now(listed("4", "site"), listed("5", "question"), listed("6", "stopped"));
  assert.equal(placeOf(several, "5"), "applications/turn/questions/5");
  // Its row, and not the page of its site, which nobody pressed for.
  assert.equal(placeOf(several, "4"), "applications/turn/addresses/see/4");
  // What it needs is in the application alone.
  assert.equal(placeOf(several, "6"), "workspace/6");
  assert.equal(placeOf(several, "9"), "workspace/9");
  assert.equal(placeOf(now(listed("5", "question")), "5"), "workspace/5");
});

void test("each notification leads to what was pressed, also where the page is already", () => {
  const first = askOf({ kind: "questions", id: "4" }, 0);
  const own = { ask: first, shown: "the person's own pick" };
  assert.equal(shownSince(own, first, "asked"), "the person's own pick");
  assert.equal(shownSince(own, askOf({ kind: "questions", id: "5" }, 0), "asked"), "asked");
  assert.equal(shownSince(own, askOf({ kind: "questions", id: "4" }, 1), "asked"), "asked");
});

void test("an address's page that opens or closes leads to no other place", () => {
  const list = askOf({ kind: "addresses" }, 0);
  assert.equal(askOf({ kind: "addresses", id: "7" }, 0), list);
  assert.notEqual(askOf({ kind: "addresses" }, 1), list);
  assert.notEqual(askOf({ kind: "addresses", see: "7" }, 0), list);
  assert.notEqual(askOf({}, 0), list);
});

void test("the application the person just finished is not the next step", () => {
  const several = now(listed("4", "site"), listed("5", "question"));
  assert.equal(nextStep(several, "4"), "workspace/5");
  assert.equal(nextStep(now(listed("4", "site")), "4"), undefined);
  assert.equal(nextStep(several, "9"), "applications/turn");
});

void test("a place stays until it is empty, then the next one with something comes", () => {
  const waits = now(listed("1", "cvChanges"), listed("2", "ready"));
  assert.equal(placeShown(undefined, waits), "changes");
  assert.equal(placeShown("addresses", waits), "changes");
  assert.equal(placeShown("ready", waits), "ready");
  assert.equal(placeShown("questions", waits), "ready");
  assert.equal(placeShown("rest", waits), "changes");
  assert.equal(placeShown("ready", now()), undefined);
});

void test("the application in hand stays, and the one at its place follows it", () => {
  const rows = now(listed("1", "question"), listed("2", "question"), listed("3", "question"));
  assert.deepEqual(rowShown(rows, { id: "2", at: 0 }), { id: "2", at: 1 });
  assert.deepEqual(rowShown(rows, { id: "9", at: 1 }), { id: "2", at: 1 });
  assert.deepEqual(rowShown(rows, { id: "9", at: 7 }), { id: "3", at: 2 });
  assert.deepEqual(rowShown(rows, undefined), { id: "1", at: 0 });
  assert.equal(rowShown([], { id: "9", at: 7 }), undefined);
});
