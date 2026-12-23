// The application "Send and go to next" opens. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { nextWaiting } from "../../../src/renderer/frame/next-waiting.ts";

const row = (id: string, is: { readonly waits?: boolean; readonly snoozed?: boolean } = {}) => ({
  id,
  href: `#workspace/${id}`,
  snoozed: is.snoozed ?? false,
  step: is.waits ? "Answer a question" : null,
});

void test("the next one that waits on the person is the first below the open one", () => {
  const rows = [row("1", { waits: true }), row("2"), row("3"), row("4", { waits: true })];
  assert.equal(nextWaiting(rows, "2"), "#workspace/4");
});

void test("after the last one, it looks again from the top", () => {
  const rows = [row("1"), row("2", { waits: true }), row("3")];
  assert.equal(nextWaiting(rows, "3"), "#workspace/2");
});

void test("the open one and a snoozed one are passed over", () => {
  const rows = [row("1", { waits: true }), row("2", { waits: true, snoozed: true }), row("3")];
  assert.equal(nextWaiting(rows, "1"), undefined);
});

void test("an open application that the list leaves out starts from the top", () => {
  assert.equal(nextWaiting([row("1"), row("2", { waits: true })], "9"), "#workspace/2");
  assert.equal(nextWaiting([row("1", { waits: true })], undefined), "#workspace/1");
});
