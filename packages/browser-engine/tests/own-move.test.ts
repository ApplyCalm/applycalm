// Whose move a tab makes while a page the agent opened loads (ARCHITECTURE §4.4). The moves of a real
// tab are tested in apps/desktop/tests/e2e/managed-policy.e2e.ts.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { loadsIn, personOpens, showsPersons } from "../src/opening.ts";
import { ownMove } from "../src/own-move.ts";

const PAGE = { isMainFrame: true, isSameDocument: false };
const REDIRECT = true;
const BY_PAGE = false;

/** Has the agent open a page in a tab, and plays what `then` says of it. */
async function opened(then: (tab: EventEmitter, move: ReturnType<typeof ownMove>) => void) {
  const tab = new EventEmitter();
  const move = ownMove(tab);
  await loadsIn(tab, { url: "https://orchard-lane.example/jobs/12", persons: false }, async () => {
    tab.emit("did-start-navigation", PAGE);
    then(tab, move);
  });
  move.stop();
  assert.equal(tab.eventNames().length, 0);
}

void test("a redirect of the agent's page is its own, and so is what the page does once it shows", () =>
  opened((tab, move) => {
    assert.equal(move.goesOn(REDIRECT), true);
    showsPersons(tab);
    tab.emit("did-navigate");
    assert.equal(move.goesOn(BY_PAGE), true);
    assert.equal(move.goesOn(REDIRECT), true);
  }));

void test("a page the person opens meanwhile goes where its site sends it, also once it shows", () =>
  opened((tab, move) => {
    personOpens(tab, "https://portal.harbour-university.example/");
    tab.emit("did-start-navigation", PAGE);
    assert.equal(move.goesOn(REDIRECT), false);
    showsPersons(tab);
    tab.emit("did-navigate");
    assert.equal(move.goesOn(BY_PAGE), false);
  }));

void test("a link pressed in the page before is none of the agent's, nor is its redirect", () =>
  opened((_tab, move) => {
    assert.equal(move.goesOn(BY_PAGE), false);
    assert.equal(move.goesOn(REDIRECT), false);
  }));

void test("a page the person opens goes on by itself too when no redirect led to it", () =>
  opened((tab, move) => {
    personOpens(tab, "https://portal.harbour-university.example/");
    tab.emit("did-start-navigation", PAGE);
    showsPersons(tab);
    tab.emit("did-navigate");
    assert.equal(move.goesOn(BY_PAGE), false);
  }));

void test("a page the person opens before the agent's load starts is theirs", async () => {
  const tab = new EventEmitter();
  const move = ownMove(tab);
  await loadsIn(tab, { url: "https://orchard-lane.example/jobs/12", persons: true }, async () => {
    personOpens(tab, "https://portal.harbour-university.example/");
    tab.emit("did-start-navigation", PAGE);
    assert.equal(move.goesOn(REDIRECT), false);
  });
  move.stop();
});

void test("a job link the agent opens is the agent's move, though the person gave it", async () => {
  const tab = new EventEmitter();
  const move = ownMove(tab);
  await loadsIn(tab, { url: "https://orchard-lane.example/jobs/12", persons: true }, async () => {
    tab.emit("did-start-navigation", PAGE);
    assert.equal(move.goesOn(REDIRECT), true);
  });
  move.stop();
});
