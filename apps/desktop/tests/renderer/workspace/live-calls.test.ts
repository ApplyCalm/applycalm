// The two views of a run (T3_FEATURES, tool-call display modes): the simple one shows the run's
// steps alone, and the detailed one each call the agent made too, with what came of it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { attached, at, filled, NOW, run, view, WORDS } from "./fill-view.ts";

type Called = Extract<FeedEvent, { kind: "call" }>;
const call = (did: Called["did"], second: number, came: Called["came"] = "done"): Called => ({
  kind: "call",
  did,
  came,
  at: at(second),
});
const row = (did: Called["did"], second: number, came: Called["came"] = "done") => ({
  at: new Date(at(second)),
  did,
  came,
});

// A step is kept before the call that made it ends, so the call comes right after its step.
const EVENTS: readonly FeedEvent[] = [
  call("readPage", 2),
  filled("First name", 3),
  call("type", 3),
  filled("Country", 4),
  call("choose", 4),
  call("type", 5, "personsField"),
  attached,
  call("attach", 9),
  call("pressButton", 10, "personsButton"),
];

function stepsOf(events: readonly FeedEvent[], detailed: boolean) {
  const shown = applicationOf(view([run(events)]), { ...WORDS, detailed }, NOW);
  const line = shown.feed.findLast((item) => item.kind === "run");
  return line?.kind === "run" ? line.steps : undefined;
}

void test("the simple view shows the run's steps, as if it held no call", () => {
  const without = EVENTS.filter((event) => event.kind !== "call");
  assert.deepEqual(stepsOf(EVENTS, false), stepsOf(without, false));
  assert.deepEqual(stepsOf(EVENTS, false), [
    { at: new Date(at(3)), step: "filledFields", detail: "First name, Country" },
    { at: new Date(at(9)), step: "attachedCv", detail: "resume.pdf" },
  ]);
});

void test("the detailed view shows each call once, with the field it filled and why one was refused", () => {
  assert.deepEqual(stepsOf(EVENTS, true), [
    row("readPage", 2),
    { ...row("type", 3), detail: "First name" },
    { ...row("choose", 4), detail: "Country" },
    row("type", 5, "personsField"),
    { at: new Date(at(9)), step: "attachedCv", detail: "resume.pdf" },
    row("pressButton", 10, "personsButton"),
  ]);
});

void test("the detailed view of a run from before calls were kept shows its fields one by one", () => {
  assert.deepEqual(stepsOf([filled("First name", 3), filled("Email", 4)], true), [
    { at: new Date(at(3)), step: "filledFields", detail: "First name" },
    { at: new Date(at(4)), step: "filledFields", detail: "Email" },
  ]);
});

void test("a second call of the same kind shows on its own when it added no step", () => {
  const opened: FeedEvent = { kind: "step", step: "openedJob", at: at(2) };
  assert.deepEqual(stepsOf([opened, call("openPage", 3), call("openPage", 5)], true), [
    { at: new Date(at(2)), step: "openedJob" },
    row("openPage", 5),
  ]);
});

void test("a second call still shows when the agent's words came before each", () => {
  const found: FeedEvent = { kind: "step", step: "foundApplyPage", at: at(2) };
  const words: FeedEvent = { kind: "agent", text: "This page is the employer's.", at: at(3) };
  const seen = stepsOf([found, words, call("findRoute", 4), words, call("findRoute", 5)], true);
  assert.deepEqual(seen, [{ at: new Date(at(2)), step: "foundApplyPage" }, row("findRoute", 5)]);
});

void test("a field or file whose page then tried to send its form is one row, with both told", () => {
  const events = [
    filled("Country", 3),
    call("choose", 3, "pageSends"),
    attached,
    call("attach", 9, "pageSends"),
  ];
  assert.deepEqual(stepsOf(events, true), [
    { ...row("choose", 3, "pageSends"), detail: "Country" },
    { ...row("attach", 9, "pageSends"), detail: "resume.pdf" },
  ]);
});

void test("a choice the page did not say it kept takes no field from the step before it", () => {
  const events = [filled("Country", 3), call("choose", 3), call("choose", 5, "sendsNotHeld")];
  assert.deepEqual(stepsOf(events, true), [
    { ...row("choose", 3), detail: "Country" },
    row("choose", 5, "sendsNotHeld"),
  ]);
});

void test("a step that already tells of a call is shown once, and a call with no step of its own shows", () => {
  const read: FeedEvent = { kind: "step", step: "readJob", at: at(3) };
  assert.deepEqual(stepsOf([read, call("keepJob", 4), call("keepJob", 5, "failed")], true), [
    { at: new Date(at(3)), step: "readJob" },
    row("keepJob", 5, "failed"),
  ]);
});
