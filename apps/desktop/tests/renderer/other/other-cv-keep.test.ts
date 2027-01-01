// What the switches, the comments and the buttons of a CV's card do for an application of another
// computer. The application is the phone's own, and a stand-in answers for the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { OpenJob } from "@applycalm/core/phone-side/open-job";
import type { Schema } from "effect";
import { drafted, finished } from "../../../src/renderer/workspace/cv-comments.ts";
import { cvKeepOf } from "../../../src/renderer/other/other-cv-keep.ts";
import { CHANGES, JOB } from "./waiting-job.ts";

const nextTurn = () => new Promise<void>((done) => setImmediate(done));

/** The card of `JOB` on a page, with what the other computer was asked. */
async function onPage(answer: Schema.Json = true) {
  const asked: [string, Schema.Json][] = [];
  const ask = (name: string, input: Schema.Json) => {
    if (name !== "getJob") asked.push([name, input]);
    return Promise.resolve({ state: "done" as const, value: name === "getJob" ? JOB : answer });
  };
  const open = new OpenJob("7", { ask, outdated: () => undefined }, true);
  open.listen(() => undefined);
  await nextTurn();
  let drafts: ReadonlyMap<number, string> = new Map();
  const card = () =>
    cvKeepOf({
      application: "7",
      changes: CHANGES,
      shown: open.shown(),
      open,
      boxes: { drafts, write: (next) => void (drafts = next) },
    });
  return { asked, card, settled: nextTurn, drafts: () => drafts };
}

void test("a change turned off stays off on the card, and Approve CV names the ones kept", async () => {
  const { asked, card, settled } = await onPage();
  card().keep(1, false);
  assert.deepEqual([card().kept(0), card().kept(1)], [true, false]);
  card().approve();
  await settled();
  assert.deepEqual(asked, [
    ["approveCv", { application: "7", revision: "a", kept: [0], own: false }],
  ]);
});

void test("the person's own file goes with every change off, and ApplyCalm's brings them back", async () => {
  const { card } = await onPage();
  card().sendOwn(true);
  assert.deepEqual([card().own, card().kept(0), card().kept(1)], [true, false, false]);
  card().sendOwn(false);
  assert.deepEqual([card().own, card().kept(0)], [false, true]);
});

void test("Send comments sends the finished ones and an open box, and the boxes close", async () => {
  const { asked, card, settled, drafts } = await onPage();
  card().comment((now) => finished(drafted(now, 0, " Shorter "), 0));
  card().comment((now) => drafted(now, 1, "Name the city"));
  assert.equal(card().commented, true);
  card().send();
  await settled();
  const comments = [
    { index: 0, text: "Shorter" },
    { index: 1, text: "Name the city" },
  ];
  assert.deepEqual(asked, [
    ["askCvChanges", { application: "7", revision: "a", comments, dropped: [] }],
  ]);
  assert.equal(drafts().size, 0);
  assert.equal(card().commented, false);
});

void test("comments the other computer did not take stay on the card, for the next press", async () => {
  const { card, settled } = await onPage(false);
  card().comment((now) => drafted(now, 1, "Name the city"));
  card().send();
  await settled();
  assert.deepEqual([...card().comments.finished], [[1, "Name the city"]]);
  assert.equal(card().commented, true);
});
