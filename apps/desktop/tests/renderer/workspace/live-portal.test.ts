import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { siteOf } from "../../../src/renderer/workspace/live-portal.ts";
import { at, view } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const HOST = "apply.workable.example";
const ask: FeedEvent = {
  kind: "site",
  address: `https://${HOST}/kestrel-maps/j/frontend-maps`,
  domain: HOST,
  at: at(20),
};
const yes: FeedEvent = { kind: "siteAnswer", confirmed: true, at: at(22) };
const frame: FeedEvent = { ...ask, domain: "forms.example", framed: true, at: at(24) };
const ran = { id: 1, state: "ended" as const, startedAt: at(0), endedAt: at(25) };
const siteIn = (status: JobView["application"]["status"]) =>
  siteOf(view([{ ...ran, events: [ask, yes, frame] }], { status }));

void test("only an application at work waits on an answer about a frame of its form", () => {
  const site = { site: HOST, siteConfirmed: true };
  assert.deepEqual(siteIn("needsYou"), { ...site, waiting: "frameSite" });
  assert.deepEqual(siteIn("applied"), site);
});
