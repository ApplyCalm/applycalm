// The line of a form a page sent with no press of the person's, held for Send it (ARCHITECTURE
// §4.4), which says sent or not sent once the form ends, at that time.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const SITE = "apply.workable.example";
const held = (form: string, second: number) =>
  ({ kind: "held", form, site: SITE, at: at(second) }) as const;
const ended = (form: string, sent: boolean, second: number) =>
  ({ kind: "heldEnded", form, sent, at: at(second) }) as const;
const letGo = (form: string, second: number) =>
  ({ kind: "heldLetGo", form, at: at(second) }) as const;
const helds = (runs: readonly (readonly FeedEvent[])[], heldOpen: readonly string[]) =>
  applicationOf(
    view(
      runs.map((events) => run(events)),
      { heldOpen },
    ),
    WORDS,
    NOW,
  ).feed.filter((item) => item.kind === "held");

void test("a form held now, or let go by Send it and on its way, shows its line with Send it", () => {
  assert.deepEqual(helds([[held("4f0c", 12)]], ["4f0c"]), [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c" },
  ]);
});

void test("a form held whose tab another application's turn has shows its line with Send it waiting (Next 340)", () => {
  const shown = view([run([held("4f0c", 12)])], { heldOpen: ["4f0c"], heldWaiting: ["4f0c"] });
  const lines = applicationOf(shown, WORDS, NOW).feed.filter((item) => item.kind === "held");
  assert.deepEqual(lines, [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c", waits: true },
  ]);
});

void test("a form gone whose end is not noted yet shows its line with Send it off, and no reason (Next 344)", () => {
  const shown = view([run([held("4f0c", 12)])], { heldOpen: [], heldWaiting: ["4f0c"] });
  const lines = applicationOf(shown, WORDS, NOW).feed.filter((item) => item.kind === "held");
  assert.deepEqual(lines, [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c", ending: true },
  ]);
});

void test("a form sent, or dropped, says so at the time it ended, in a later run too", () => {
  const first = [held("4f0c", 12), ended("4f0c", true, 18), held("9a1b", 20)];
  assert.deepEqual(helds([first, [ended("9a1b", false, 30)]], []), [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c", sent: new Date(at(18)) },
    { kind: "held", at: new Date(at(20)), site: SITE, form: "9a1b", notSent: new Date(at(30)) },
  ]);
});

void test("a form Send it let go whose site gave no answer says so at the time it ended", () => {
  const noAnswer = { ...ended("4f0c", false, 18), noAnswer: true } as const;
  assert.deepEqual(helds([[held("4f0c", 12), noAnswer]], []), [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c", noAnswer: new Date(at(18)) },
  ]);
});

void test("a form no longer held that never ended, as when the app closed, was not sent", () => {
  assert.deepEqual(helds([[held("4f0c", 12)]], []), [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c", notSent: new Date(at(12)) },
  ]);
});

void test("a form Send it let go that never ended, as when the app quit before its site answered, had no answer from it", () => {
  assert.deepEqual(helds([[held("4f0c", 12), letGo("4f0c", 15)]], []), [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c", noAnswer: new Date(at(15)) },
  ]);
});

void test("a form Send it let go that ended, or is on its way, says what its end says", () => {
  const first = [held("4f0c", 12), letGo("4f0c", 15), ended("4f0c", true, 18)];
  assert.deepEqual(helds([first, [held("9a1b", 20), letGo("9a1b", 22)]], ["9a1b"]), [
    { kind: "held", at: new Date(at(12)), site: SITE, form: "4f0c", sent: new Date(at(18)) },
    { kind: "held", at: new Date(at(20)), site: SITE, form: "9a1b" },
  ]);
});

void test("a form a page sent after the provider question leaves the question showing", () => {
  const asks: FeedEvent = { kind: "provider", provider: "https://llm.example/v1", at: at(1) };
  const sent = [asks, held("4f0c", 9)];
  for (const events of [sent, [...sent, letGo("4f0c", 10)], [...sent, ended("4f0c", false, 12)]]) {
    const waiting = applicationOf(view([run(events, "failed")]), WORDS, NOW);
    assert.equal(
      waiting.feed.some((item) => item.kind === "provider"),
      true,
    );
  }
});
