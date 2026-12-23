// Where a job's link from outside goes (ARCHITECTURE §9): into the empty box of a new application,
// or into a notice that waits for the person when a draft, a dialog or a form is in the way.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  arrivedLink,
  draftInBox,
  fillBox,
  mayOpen,
  moveFor,
  waitsFor,
} from "../../../src/renderer/workspace/arrived-link.ts";
import { boxes, setSending } from "../../../src/renderer/workspace/box-draft.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = "https://orchard-lane.example/careers/support";
const FREE = {
  route: "workspace/new",
  busy: false,
  typed: false,
  draft: false,
  came: true,
} as const;
const NEW = "new";
const empty = boxes.get(NEW);
const reset = () => boxes.change(NEW, () => empty);

void test("a link that comes to an empty box goes in, and opens the box from another page", () => {
  for (const route of ["", "workspace", "workspace/new", "workspace/new/3"])
    assert.equal(moveFor({ ...FREE, route }), "fill", route);
  for (const route of ["applications", "applications/12", "cv", "cv/4", "profile"])
    assert.equal(moveFor({ ...FREE, route }), "open", route);
});

void test("a link waits while an application is open, as leaving one closes its search tabs", () => {
  for (const route of ["workspace/12", "workspace/123456789"]) {
    assert.equal(moveFor({ ...FREE, route }), "wait", route);
    assert.equal(moveFor({ ...FREE, route, came: false }), "wait", route);
  }
});

void test("a link waits while a draft, a dialog or a page that may hold a form is in the way", () => {
  assert.equal(moveFor({ ...FREE, draft: true }), "wait");
  assert.equal(moveFor({ ...FREE, busy: true }), "wait");
  // The box on screen takes the link beside such a field. Another page would drop its words.
  assert.equal(moveFor({ ...FREE, typed: true }), "fill");
  assert.equal(moveFor({ ...FREE, typed: true, route: "cv/4" }), "wait");
  for (const route of [
    "setup",
    "setup/ai",
    "profile/contact",
    "profile/job/3",
    "answers/7",
    "cv/import",
    "cv/4/edit",
  ])
    assert.equal(moveFor({ ...FREE, route }), "wait", route);
});

void test("a link that waited goes in as the person opens the box, and moves no page by itself", () => {
  assert.equal(moveFor({ ...FREE, came: false }), "fill");
  assert.equal(moveFor({ ...FREE, came: false, route: "applications" }), "wait");
  assert.equal(moveFor({ ...FREE, came: false, draft: true }), "wait");
});

void test("the notice says all that stands in the link's way", () => {
  assert.deepEqual(waitsFor("applications", false), []);
  assert.deepEqual(waitsFor("applications", true), ["words"]);
  // Leaving it closes its search tabs, so the person reads that before the press.
  assert.deepEqual(waitsFor("workspace/12", false), ["application"]);
  assert.deepEqual(waitsFor("workspace/12", true), ["application", "words"]);
  assert.deepEqual(waitsFor("profile/contact", true), ["form", "words"]);
  // The set-up goes on, and the link is in the box after it.
  assert.deepEqual(waitsFor("setup/cvs", false), ["setup"]);
});

void test("Settings and a message on its way leave the person no button to open the job", () => {
  // What is typed in Settings goes with it, whatever page it covers.
  for (const route of ["workspace/new/3", "workspace/12", "profile/contact"])
    assert.deepEqual(waitsFor(route, true, { covered: true }), ["settings"], route);
  assert.equal(mayOpen(["settings"]), false);
  assert.equal(mayOpen(["setup"]), false);
  // A send that fails gives the box its words back, beside an address put there meanwhile.
  assert.deepEqual(waitsFor("workspace/new", true, { sending: true }), ["sending"]);
  assert.deepEqual(waitsFor("workspace/12", true, { sending: true }), ["application", "sending"]);
  assert.equal(mayOpen(["application", "sending"]), false);
  assert.equal(mayOpen(["application", "form", "words"]), true);
  assert.equal(mayOpen([]), true);
});

void test("the box holds a draft from its first word until its message is on its way", () => {
  assert.equal(draftInBox(), false);
  boxes.change(NEW, (box) => ({ ...box, text: " \n" }));
  assert.equal(draftInBox(), false);
  boxes.change(NEW, (box) => ({ ...box, text: "Orchard Lane, support" }));
  assert.equal(draftInBox(), true);
  reset();
  // A message that is refused comes back to the box.
  setSending(NEW, true);
  assert.equal(draftInBox(), true);
  setSending(NEW, false);
  assert.equal(draftInBox(), false);
});

void test("a link takes the place of the words, and nothing waits after it", () => {
  boxes.change(NEW, (box) => ({ ...box, text: "Orchard Lane", unsent: true }));
  arrivedLink.change(NEW, () => ({ kind: "address", address: JOB }));
  fillBox(JOB);
  const box = boxes.get(NEW);
  assert.equal(box.text, JOB);
  assert.equal(box.unsent, false);
  assert.equal(arrivedLink.get(NEW), undefined);
  reset();
});
