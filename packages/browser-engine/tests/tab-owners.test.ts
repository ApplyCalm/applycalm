// Per-tab application ownership registry (ARCHITECTURE §4.5, Next 14 & Next 42):
// child tabs inherit the application of their opener and keep it even when the primary tab moves
// on to another application.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTabOwners } from "../src/tab-owners.ts";

void test("a search result and its popups never own work, even after the posting closes", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  owners.bindSource(11, 1);
  owners.inheritChild(11, 12);
  owners.inheritChild(12, 13);
  assert.deepEqual([...owners.tabsOfOwner(1)], [10]);
  owners.forgetOwner(1);
  owners.bindSource(14, 1);
  for (const id of [11, 12, 13, 14]) {
    assert.equal(owners.isChild(id), true);
    assert.equal(owners.ownerOf(id), undefined);
    assert.equal(owners.sourceOf(id), 1);
    owners.forget(id);
    assert.equal(owners.sourceOf(id), undefined);
  }
});

void test("a page opened to look at a site keeps the address asked about, with its popups", () => {
  const owners = createTabOwners();
  const asked = { application: 1, address: "https://jobs.example/apply" };
  owners.bindSource(11, 1);
  assert.equal(owners.askedOn(11), undefined, "a search result asks about nothing");
  owners.bindSource(12, 1);
  owners.markAsked(12, asked);
  owners.inheritChild(12, 13);
  assert.deepEqual([owners.askedOn(12), owners.askedOn(13)], [asked, asked]);
  assert.deepEqual([owners.sourceOf(13), owners.ownerOf(13)], [1, undefined]);
  owners.forget(12);
  assert.equal(owners.askedOn(12), undefined);
  owners.forgetOwner(1);
  assert.equal(owners.askedOn(13), undefined, "a job whose posting closed takes no form");
});

void test("the agent's own tab keeps the address asked about until a turn takes it again", () => {
  const owners = createTabOwners();
  const asked = { application: 1, address: "https://jobs.example/apply" };
  owners.bindPrimary(10, 1);
  owners.markAsked(10, asked);
  assert.deepEqual([owners.askedOn(10), owners.ownerOf(10)], [asked, 1]);
  assert.deepEqual([owners.isChild(10), owners.sourceOf(10)], [false, undefined]);
  owners.bindPrimary(10, 1);
  assert.equal(owners.askedOn(10), undefined);
});

void test("a page the person used counts as used until a turn or their own way elsewhere moves it on", () => {
  const owners = createTabOwners();
  const asked = { application: 1, address: "https://jobs.example/apply" };
  owners.bindPersons(10, 1);
  assert.equal(owners.usedIn(10), false);
  for (const moves of [() => owners.movesOn(10), () => owners.bindPrimary(10, 1)]) {
    owners.markAsked(10, asked);
    owners.personUsed(10);
    assert.deepEqual([owners.usedIn(10), owners.keepsAsked(10, 1)], [true, true]);
    moves();
    assert.deepEqual([owners.usedIn(10), owners.askedOn(10)], [false, undefined]);
  }
});

void test("a tab holds the form a fill took it for until another application or form takes it", () => {
  const owners = createTabOwners();
  const form = { application: 1, address: "https://jobs.example/apply" };
  owners.bindPrimary(10, 1);
  assert.equal(owners.holdsForm(10, form), false);
  owners.markFilled(10, form);
  owners.bindPrimary(10, 1);
  assert.equal(owners.holdsForm(10, form), true, "its own next turn leaves the form there");
  assert.equal(owners.holdsForm(10, { ...form, address: "https://other.example/apply" }), false);
  owners.movesOn(10);
  assert.equal(owners.holdsForm(10, form), false, "the person sent the tab to another address");
  assert.equal(owners.filledFor(10), 1, "which Back can undo");
  owners.bindPrimary(10, 2);
  owners.bindPrimary(10, 1);
  assert.equal(owners.holdsForm(10, form), false);
  owners.markFilled(10, form);
  owners.forget(10);
  assert.equal(owners.filledFor(10), undefined);
});

void test("a tab whose page closed holds no form and stays its application's", () => {
  const owners = createTabOwners();
  const form = { application: 1, address: "https://jobs.example/apply" };
  owners.bindPrimary(10, 1);
  owners.markFilled(10, form);
  owners.personUsed(10);
  owners.markAsked(10, form);
  owners.emptied(10);
  assert.deepEqual(
    [owners.usedIn(10), owners.askedOn(10), owners.filledFor(10), owners.holdsForm(10, form)],
    [false, undefined, undefined, false],
  );
  assert.equal(owners.ownerOf(10), 1);
});

void test("an application that comes back to work has the tabs no other one took since", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  owners.inheritChild(10, 11);
  owners.inheritChild(10, 12);
  owners.leaveOwner(1);
  assert.equal(owners.ownerOf(11), undefined);
  owners.bindPrimary(10, 2);
  owners.forget(12);
  assert.equal(owners.returnOwner(1), false, "another application has the first tab");
  assert.deepEqual([10, 11, 12].map(owners.ownerOf), [2, 1, undefined]);
  owners.leaveOwner(2);
  assert.equal(owners.returnOwner(2), true);
  // Asked again, as at the person's next move, it takes nothing more.
  owners.bindPrimary(11, 2);
  owners.returnOwner(1);
  assert.equal(owners.ownerOf(11), 2);
});

void test("an application whose posting closed has no tab to come back to", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  owners.inheritChild(10, 11);
  owners.leaveOwner(1);
  owners.inheritChild(10, 12);
  owners.bindPrimary(12, 1);
  owners.forgetOwner(1);
  assert.equal(owners.returnOwner(1), false);
  assert.deepEqual([10, 11, 12].map(owners.ownerOf), [undefined, undefined, undefined]);
});

void test("a tab still tells who had it last once its application left work or its posting closed", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  owners.inheritChild(10, 11);
  owners.inheritChild(10, 12);
  assert.equal(owners.lastOwnerOf(11), 1);
  owners.leaveOwner(1);
  owners.bindPrimary(10, 2);
  owners.inheritChild(10, 13);
  assert.deepEqual([10, 11, 12, 13].map(owners.lastOwnerOf), [2, 1, 1, 2]);
  owners.forgetOwner(1);
  assert.deepEqual([owners.ownerOf(11), owners.lastOwnerOf(11)], [undefined, 1]);
  owners.forget(11);
  assert.equal(owners.lastOwnerOf(11), undefined);
});

void test("a tab the person opened for an application had no turn of it until one takes it", () => {
  const owners = createTabOwners();
  const heard: number[] = [];
  owners.onBind(() => heard.push(10));
  owners.bindPersons(10, 1);
  owners.inheritChild(10, 11);
  assert.deepEqual([owners.ownerOf(10), owners.turnOf(10)], [1, undefined]);
  assert.deepEqual([owners.ownerOf(11), owners.turnOf(11)], [1, undefined]);
  // It leaves work and comes back with its tab, and still no turn had it.
  owners.leaveOwner(1);
  owners.returnOwner(1);
  assert.deepEqual([owners.ownerOf(10), owners.turnOf(10)], [1, undefined]);
  owners.bindPrimary(10, 1);
  assert.equal(owners.turnOf(10), 1);
  owners.bindPersons(10, 2);
  assert.deepEqual([owners.ownerOf(10), owners.turnOf(10)], [2, undefined]);
  owners.forget(10);
  owners.bindPrimary(10, 3);
  assert.equal(owners.turnOf(10), 3);
  assert.equal(heard.length, 4);
});

void test("a listener hears each binding of the primary tab until it stops", () => {
  const owners = createTabOwners();
  const heard: (number | undefined)[] = [];
  const stop = owners.onBind(() => heard.push(owners.ownerOf(10)));
  owners.bindPrimary(10, 1);
  owners.inheritChild(10, 11);
  owners.bindPrimary(10, 2);
  stop();
  owners.bindPrimary(10, 3);
  assert.deepEqual(heard, [1, 2]);
});

void test("child tabs inherit their opener's application and keep it after the primary tab switches", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  assert.equal(owners.ownerOf(10), 1);

  owners.inheritChild(10, 11);
  assert.equal(owners.ownerOf(11), 1);
  assert.equal(owners.isChild(11), true);
  assert.equal(owners.isChild(10), false);

  // Nested popup opened from child 11 also inherits application 1.
  owners.inheritChild(11, 12);
  assert.equal(owners.ownerOf(12), 1);

  // Primary tab switches to application 2; existing child tabs remain bound to application 1.
  owners.bindPrimary(10, 2);
  assert.equal(owners.ownerOf(10), 2);
  assert.equal(owners.ownerOf(11), 1);
  assert.equal(owners.ownerOf(12), 1);

  // New popup opened from primary tab now inherits application 2.
  owners.inheritChild(10, 13);
  assert.equal(owners.ownerOf(13), 2);
  assert.deepEqual([...owners.childOwners()], [1, 2]);

  // Dropping a closed child tab forgets it cleanly.
  owners.forget(11);
  assert.equal(owners.ownerOf(11), undefined);
  assert.equal(owners.isChild(11), false);

  // A closed posting clears its application's tabs without touching other applications.
  owners.forgetOwner(1);
  assert.equal(owners.ownerOf(12), undefined);
  assert.equal(owners.ownerOf(10), 2);
  assert.equal(owners.ownerOf(13), 2);
});

void test("a tab the person opened, and each a page there opens, has their application and is their own", () => {
  const owners = createTabOwners();
  owners.bindPrimary(1, 7);
  owners.inheritChild(1, 2);
  owners.inheritChild(1, 3);
  owners.markOwn(3);
  owners.inheritChild(3, 4);
  assert.deepEqual(
    [1, 2, 3, 4].map((id) => owners.isOwn(id)),
    [false, false, true, true],
  );
  assert.deepEqual([owners.ownerOf(3), owners.ownerOf(4), owners.isChild(4)], [7, 7, true]);
  owners.forget(3);
  assert.equal(owners.isOwn(3), false);
});

void test("each leave of a tab is one of its own, until its application is back or another has the tab", () => {
  const owners = createTabOwners();
  const heard: (number | undefined)[] = [];
  const stop = owners.onLeave((leave) => {
    assert.equal(leave, owners.leaveOf(10));
    heard.push(leave);
  });
  owners.bindPrimary(10, 1);
  assert.equal(owners.leaveOf(10), undefined);
  owners.leaveOwner(1);
  owners.leaveOwner(1);
  assert.deepEqual(heard, [1], "it left once");
  owners.returnOwner(1);
  assert.equal(owners.leaveOf(10), undefined);
  owners.leaveOwner(1);
  owners.bindPrimary(10, 2);
  assert.equal(owners.leaveOf(10), undefined);
  owners.leaveOwner(2);
  assert.deepEqual(heard, [1, 2, 3]);
  owners.forgetOwner(2);
  assert.equal(owners.leaveOf(10), 3, "what is there has its minute, though it comes back no more");
  stop();
  owners.bindPrimary(10, 3);
  owners.leaveOwner(3);
  assert.equal(heard.length, 3);
});

void test("a tab a page or the person opened stands beside the first one, and a page to look at does not", () => {
  const owners = createTabOwners();
  const beside = () => [10, 11, 12, 13].filter(owners.isBeside);
  owners.inheritChild(10, 13);
  owners.bindPrimary(10, 1);
  owners.inheritChild(10, 11);
  owners.bindSource(12, 1);
  assert.deepEqual(beside(), [11], "one opened before the first application is of none");
  owners.leaveOwner(1);
  assert.deepEqual(beside(), [11]);
});

void test("a tab opened beside one that was left has a leave of its own, and comes back with it", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  owners.leaveOwner(1);
  const heard: (readonly [number, boolean])[] = [];
  owners.onLeave((leave, opened) => heard.push([leave, opened]));
  owners.inheritChild(10, 11);
  owners.inheritChild(11, 12);
  assert.deepEqual([owners.leaveOf(10), owners.leaveOf(11), owners.leaveOf(12)], [1, 2, 3]);
  assert.deepEqual(heard, [
    [2, true],
    [3, true],
  ]);
  owners.returnOwner(1);
  assert.deepEqual([10, 11, 12].map(owners.ownerOf), [1, 1, 1]);
  assert.equal(owners.leaveOf(11), undefined);
});

void test("a page to look at that opens once its application left has a leave of its own too", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  owners.bindSource(11, 1);
  assert.equal(owners.leaveOf(11), undefined, "it is at work");
  owners.leaveOwner(1);
  owners.bindSource(12, 1);
  assert.equal(owners.leaveOf(12), 2);
});

void test("a tab opened once a posting closed has its leave, and no return brings it back", () => {
  const owners = createTabOwners();
  owners.bindPrimary(10, 1);
  owners.leaveOwner(1);
  owners.forgetOwner(1);
  owners.inheritChild(10, 11);
  assert.deepEqual([owners.leaveOf(10), owners.leaveOf(11)], [1, 2]);
  assert.equal(owners.returnOwner(1), false);
  assert.equal(owners.ownerOf(11), undefined);
});
