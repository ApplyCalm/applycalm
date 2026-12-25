// When "Edit from here" is off: the page says so on the grounds the main process refuses it on
// (job-rewind.test.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { rewindOffFor } from "../../../src/renderer/workspace/use-rewind.ts";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { at, run, view } from "./fill-view.ts";

const question: FeedEvent = {
  kind: "question",
  number: 1,
  question: "When can you start?",
  draft: "",
  saveable: true,
  at: at(9),
};
const answer: FeedEvent = {
  kind: "answer",
  number: 1,
  text: "In May.",
  saved: false,
  at: at(12),
};
const site: FeedEvent = {
  kind: "site",
  address: "https://kestrelmaps.example/apply",
  domain: "kestrelmaps.example",
  at: at(5),
};

void test("it is on while nothing works or waits", () => {
  assert.equal(rewindOffFor(view([run([question, answer])])), undefined);
  assert.equal(
    rewindOffFor(view([run([site, { kind: "siteAnswer", confirmed: true, at: at(7) }])])),
    undefined,
  );
});

void test("it is off while a turn works or is about to, though the agent asks", () => {
  assert.equal(rewindOffFor(view([run([question], "working")], { working: true })), "working");
  assert.equal(rewindOffFor(view([run([])], { goingOn: true })), "working");
});

void test("it is off while a site or a question waits for an answer", () => {
  assert.equal(rewindOffFor(view([run([question])])), "asked");
  assert.equal(rewindOffFor(view([run([site])])), "asked");
});

void test("it is off while a form waits for Send it, in this tab or in the line", () => {
  assert.equal(rewindOffFor(view([run([])], { heldOpen: ["form-1"] })), "held");
  assert.equal(rewindOffFor(view([run([])], { heldWaiting: ["form-1"] })), "held");
});
