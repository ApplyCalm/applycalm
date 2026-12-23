// The row menu's commands for a follow-up reminder: which show depends on its status and its day.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import { listedOf } from "../../../src/renderer/applications/live-record.ts";
import { followUpItems } from "../../../src/renderer/frame/follow-up-items.ts";
import type { ListedApplication } from "../../../src/shared/applications.ts";
import { dayAfter } from "../../../src/shared/follow-ups.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROW: ListedApplication = {
  id: "3",
  company: "Orchard Lane",
  role: "Support Engineer",
  location: null,
  sourceUrl: null,
  route: null,
  status: "applied",
  changedAt: "2026-12-03T15:00:00.000Z",
  postingClosedAt: null,
};

const t = await createInstance().init({ lng: "cimode" });

/** The commands' names for the made-up application with `row` changed. */
const commandsOf = (row: Partial<ListedApplication>) =>
  followUpItems({
    t,
    locale: "en",
    job: listedOf({ ...ROW, ...row }, "New application"),
    save: () => assert.fail("No command ran"),
  }).map(({ label }) => label);

void test("an Applied application offers what its reminder can do now", () => {
  assert.deepEqual(commandsOf({}), ["followUp.set"]);
  assert.deepEqual(commandsOf({ followUpOn: dayAfter(new Date(), 2) }), [
    "followUp.change",
    "followUp.remove",
  ]);
  assert.deepEqual(commandsOf({ followUpOn: dayAfter(new Date(), -1) }), [
    "followUp.done",
    "followUp.later",
    "followUp.change",
  ]);
});

void test("an application in any other status offers none", () => {
  for (const status of ["inbox", "inProgress", "interview", "offer", "archived"] as const)
    assert.deepEqual(commandsOf({ status }), []);
});
